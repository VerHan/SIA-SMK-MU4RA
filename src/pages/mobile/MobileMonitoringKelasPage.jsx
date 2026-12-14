/* ============================================================
   MobileMonitoringKelasPage.jsx — Pengawas Kelas Live (Mobile PWA)
   Khusus role Kepsek / Pengawas Kelas & Admin.
   Memantau guru mengajar, mapel, jam pelajaran, status absensi,
   dan ringkasan kehadiran siswa secara live.
   ============================================================ */

import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getMasterTimeSlots,
  getMonitoringClasses,
  getJakartaToday,
} from '../../services/api';

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];

function getCurrentSchoolDay() {
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const today = dayNames[new Date().getDay()];
  return DAYS.includes(today) ? today : 'Senin';
}

function detectCurrentJamKe(slots) {
  if (!slots || slots.length === 0) return 1;
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();
  for (const slot of slots) {
    if (slot.type !== 'pelajaran' || !slot.start || !slot.end) continue;
    const [sh, sm] = slot.start.split(':').map(Number);
    const [eh, em] = slot.end.split(':').map(Number);
    if (currentMins >= sh * 60 + sm && currentMins <= eh * 60 + em) {
      return Number(slot.jamKe) || 1;
    }
  }
  return Number(slots.find(s => s.type === 'pelajaran')?.jamKe) || 1;
}

const STATUS_META = {
  selesai: {
    label: 'Absen Selesai',
    dot: '#10B981',
    text: '#065F46',
    bg: '#ECFDF5',
    border: '#A7F3D0',
  },
  guru_hadir: {
    label: 'Belum Absen',
    dot: '#F59E0B',
    text: '#92400E',
    bg: '#FFFBEB',
    border: '#FDE68A',
  },
  kosong: {
    label: 'Kelas Kosong',
    dot: '#EF4444',
    text: '#991B1B',
    bg: '#FEF2F2',
    border: '#FECACA',
  },
  tidak_ada_jadwal: {
    label: 'Tanpa Jadwal',
    dot: '#94A3B8',
    text: '#475569',
    bg: '#F8FAFC',
    border: '#E2E8F0',
  },
  jam_kosong: {
    label: 'Tanpa Jadwal',
    dot: '#94A3B8',
    text: '#475569',
    bg: '#F8FAFC',
    border: '#E2E8F0',
  },
};

const FILTER_OPTIONS = [
  { key: 'all', label: 'Semua' },
  { key: 'kosong', label: 'Kosong' },
  { key: 'guru_hadir', label: 'Belum Absen' },
  { key: 'selesai', label: 'Selesai' },
];

export default function MobileMonitoringKelasPage() {
  const [selectedDay, setSelectedDay] = useState(getCurrentSchoolDay);
  const [selectedJam, setSelectedJam] = useState(1);
  const [selectedDate, setSelectedDate] = useState(getJakartaToday);
  const [statusFilter, setStatusFilter] = useState('all');
  const [autoDetected, setAutoDetected] = useState(false);
  const [detailItem, setDetailItem] = useState(null);

  const { data: allSlots = [] } = useQuery({
    queryKey: ['master-sesi'],
    queryFn: getMasterTimeSlots,
    staleTime: 5 * 60 * 1000,
  });

  const pelajaranSlots = useMemo(
    () => allSlots.filter(s => s.type === 'pelajaran'),
    [allSlots]
  );

  useEffect(() => {
    if (!autoDetected && pelajaranSlots.length > 0) {
      setSelectedJam(detectCurrentJamKe(pelajaranSlots));
      setAutoDetected(true);
    }
  }, [autoDetected, pelajaranSlots]);

  const { data: monitoring, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['monitoring-kelas', selectedDay, selectedJam, selectedDate],
    queryFn: () => getMonitoringClasses({ day: selectedDay, jamKe: selectedJam, date: selectedDate }),
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });

  const items = monitoring?.items || [];

  const summary = useMemo(() => ({
    selesai: items.filter(i => i.status === 'selesai').length,
    guruHadir: items.filter(i => i.status === 'guru_hadir').length,
    kosong: items.filter(i => i.status === 'kosong').length,
    total: items.length,
  }), [items]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return items;
    return items.filter(i => i.status === statusFilter);
  }, [items, statusFilter]);

  const activeSlot = pelajaranSlots.find(s => Number(s.jamKe) === Number(selectedJam));

  const handleResetNow = () => {
    setSelectedDay(getCurrentSchoolDay());
    setSelectedDate(getJakartaToday());
    setSelectedJam(detectCurrentJamKe(pelajaranSlots));
    setStatusFilter('all');
  };

  return (
    <div style={{ padding: '12px 16px 32px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Header Compact */}
      <div
        className="sia-client-surface"
        style={{
          padding: '16px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '12px',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#1D4ED8' }}>
            Pengawas Kelas Live
          </div>
          <h1 style={{ fontSize: '19px', fontWeight: 700, margin: '2px 0 3px', color: '#0F172A', letterSpacing: '-0.02em' }}>
            {selectedDay}, Jam ke-{selectedJam}
          </h1>
          <p style={{ fontSize: '12.5px', color: '#64748B', margin: 0, fontVariantNumeric: 'tabular-nums' }}>
            {activeSlot ? `${activeSlot.start} – ${activeSlot.end}` : selectedDate} · {summary.total} kelas
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={handleResetNow}
            style={{
              minHeight: '44px',
              padding: '0 12px',
              borderRadius: '10px',
              background: '#F8FAFC',
              border: '1px solid #CBD5E1',
              color: '#0F172A',
              fontSize: '12.5px',
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Sekarang
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            aria-label="Segarkan data"
            style={{
              minWidth: '44px',
              minHeight: '44px',
              borderRadius: '10px',
              background: '#1D4ED8',
              border: 'none',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {isFetching && !isLoading ? (
              '…'
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
        {[
          { key: 'selesai', label: 'Absen Selesai', value: summary.selesai, color: '#059669', bg: '#ECFDF5', border: '#A7F3D0' },
          { key: 'guru_hadir', label: 'Belum Absen', value: summary.guruHadir, color: '#D97706', bg: '#FFFBEB', border: '#FDE68A' },
          { key: 'kosong', label: 'Kelas Kosong', value: summary.kosong, color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
        ].map(stat => (
          <button
            key={stat.key}
            type="button"
            onClick={() => setStatusFilter(prev => (prev === stat.key ? 'all' : stat.key))}
            style={{
              minHeight: '64px',
              background: stat.bg,
              borderRadius: '14px',
              padding: '10px 8px',
              textAlign: 'center',
              border: `1.5px solid ${statusFilter === stat.key ? stat.color : stat.border}`,
              cursor: 'pointer',
            }}
          >
            <div style={{ fontSize: '20px', fontWeight: 800, color: stat.color, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
              {isLoading ? '—' : stat.value}
            </div>
            <div style={{ fontSize: '11px', fontWeight: 600, color: '#475569', marginTop: '3px' }}>
              {stat.label}
            </div>
          </button>
        ))}
      </div>

      {/* Date + Day Controls */}
      <div style={{
        background: '#FFFFFF',
        borderRadius: '14px',
        padding: '12px',
        border: '1px solid #E2E8F0',
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '8px',
      }}>
        <div>
          <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748B', marginBottom: '4px' }}>
            TANGGAL
          </label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            style={{
              width: '100%',
              minHeight: '44px',
              padding: '0 10px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              fontSize: '13px',
              background: '#FFFFFF',
              fontVariantNumeric: 'tabular-nums',
            }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748B', marginBottom: '4px' }}>
            HARI JADWAL
          </label>
          <select
            value={selectedDay}
            onChange={(e) => setSelectedDay(e.target.value)}
            style={{
              width: '100%',
              minHeight: '44px',
              padding: '0 10px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              fontSize: '13px',
              fontWeight: 600,
              background: '#FFFFFF',
            }}
          >
            {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      </div>

      {/* Horizontal Scrollable Jam-Ke Bar */}
      <div>
        <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', marginBottom: '6px', paddingLeft: '2px' }}>
          PILIH JAM PELAJARAN
        </div>
        <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
          {(pelajaranSlots.length > 0 ? pelajaranSlots : [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ jamKe: n }))).map(slot => {
            const jam = Number(slot.jamKe);
            const isActive = Number(selectedJam) === jam;
            return (
              <button
                key={jam}
                type="button"
                onClick={() => setSelectedJam(jam)}
                style={{
                  minWidth: '64px',
                  minHeight: '44px',
                  padding: '6px 10px',
                  borderRadius: '12px',
                  flexShrink: 0,
                  border: `1.5px solid ${isActive ? '#D97706' : '#E2E8F0'}`,
                  background: isActive ? '#D97706' : '#FFFFFF',
                  color: isActive ? '#FFFFFF' : '#334155',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 800 }}>Jam {jam}</span>
                {slot.start && (
                  <span style={{ fontSize: '10px', opacity: isActive ? 0.9 : 0.65 }}>{slot.start}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status Filter Row */}
      <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
        {FILTER_OPTIONS.map(opt => {
          const active = statusFilter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setStatusFilter(opt.key)}
              style={{
                minHeight: '38px',
                padding: '0 12px',
                borderRadius: '10px',
                flexShrink: 0,
                border: `1px solid ${active ? '#0F172A' : '#CBD5E1'}`,
                background: active ? '#0F172A' : '#FFFFFF',
                color: active ? '#FFFFFF' : '#475569',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Class Cards List */}
      {isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {[1, 2, 3, 4].map(n => (
            <div key={n} style={{ height: '92px', borderRadius: '14px', background: '#E2E8F0', opacity: 0.6 }} />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div style={{
          background: '#FFFFFF',
          borderRadius: '14px',
          padding: '28px 16px',
          textAlign: 'center',
          fontSize: '13px',
          color: '#64748B',
          border: '1px solid #E2E8F0',
        }}>
          Tidak ada kelas dengan status tersebut pada jam ke-{selectedJam}.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredItems.map(item => {
            const meta = STATUS_META[item.status] || STATUS_META.tidak_ada_jadwal;
            const att = item.attendanceSummary || { hadir: 0, izin: 0, sakit: 0, alpha: 0, recorded: 0 };
            const totalStudents = item.totalStudents || 0;
            const clickable = Boolean(item.schedule);

            return (
              <button
                key={item.kelasId}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && setDetailItem(item)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  background: '#FFFFFF',
                  border: `1px solid ${meta.border}`,
                  borderLeft: `4px solid ${meta.dot}`,
                  borderRadius: '14px',
                  padding: '12px 14px',
                  cursor: clickable ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                    {item.kelasName}
                  </span>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: meta.text,
                  }}>
                    <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: meta.dot }} />
                    {meta.label}
                  </span>
                </div>

                {item.schedule ? (
                  <>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: '#1E293B' }}>
                      {item.schedule.subject}
                    </div>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '12px',
                      color: '#64748B',
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      <span>{item.schedule.teacher} · R. {item.schedule.room || '—'}</span>
                      {att.recorded > 0 ? (
                        <span style={{ fontWeight: 700, color: '#059669' }}>
                          {att.hadir}/{totalStudents || att.recorded} hadir
                        </span>
                      ) : (
                        <span style={{ color: '#94A3B8' }}>Ketuk detail ›</span>
                      )}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: '12px', color: '#94A3B8' }}>
                    Tidak ada jadwal pelajaran pada jam ke-{selectedJam}.
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Detail Sheet Modal */}
      {detailItem && (
        <div
          onClick={() => setDetailItem(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '12px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '480px',
              maxHeight: '80vh',
              overflowY: 'auto',
              background: '#FFFFFF',
              borderRadius: '20px',
              padding: '18px',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
              <div>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#D97706' }}>
                  {detailItem.kelasName} · Jam ke-{selectedJam}
                </div>
                <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', margin: '2px 0' }}>
                  {detailItem.schedule?.subject}
                </h3>
                <p style={{ fontSize: '12px', color: '#64748B', margin: 0 }}>
                  Guru: {detailItem.schedule?.teacher} · Ruang {detailItem.schedule?.room || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                aria-label="Tutup detail"
                style={{
                  minWidth: '40px',
                  minHeight: '40px',
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  background: '#F8FAFC',
                  fontSize: '16px',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            {/* Attendance Breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '14px' }}>
              {[
                { label: 'Hadir', value: detailItem.attendanceSummary?.hadir ?? 0, color: '#059669', bg: '#ECFDF5' },
                { label: 'Izin', value: detailItem.attendanceSummary?.izin ?? 0, color: '#2563EB', bg: '#EFF6FF' },
                { label: 'Sakit', value: detailItem.attendanceSummary?.sakit ?? 0, color: '#D97706', bg: '#FFFBEB' },
                { label: 'Alpha', value: detailItem.attendanceSummary?.alpha ?? 0, color: '#DC2626', bg: '#FEF2F2' },
              ].map(box => (
                <div key={box.label} style={{ background: box.bg, borderRadius: '12px', padding: '10px 6px', textAlign: 'center' }}>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: box.color, fontVariantNumeric: 'tabular-nums' }}>
                    {box.value}
                  </div>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: '#475569' }}>{box.label}</div>
                </div>
              ))}
            </div>

            {/* Absent / Excused Students List */}
            <div>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                Siswa Tidak Hadir ({detailItem.absentStudents?.length || 0})
              </div>
              {(detailItem.attendanceSummary?.recorded ?? 0) === 0 ? (
                <div style={{ padding: '12px', borderRadius: '10px', background: '#F8FAFC', fontSize: '12px', color: '#64748B' }}>
                  Guru pengampu belum mengirimkan absensi untuk sesi jam ini.
                </div>
              ) : (detailItem.absentStudents || []).length === 0 ? (
                <div style={{ padding: '12px', borderRadius: '10px', background: '#ECFDF5', fontSize: '12px', color: '#065F46', fontWeight: 600 }}>
                  Seluruh siswa tercatat hadir di kelas ini.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {detailItem.absentStudents.map((st, idx) => (
                    <div key={st.studentId || idx} style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      fontSize: '13px',
                    }}>
                      <span style={{ fontWeight: 600, color: '#0F172A' }}>{st.studentName}</span>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: st.status === 'alpha' ? '#DC2626' : st.status === 'sakit' ? '#D97706' : '#2563EB',
                      }}>
                        {st.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
