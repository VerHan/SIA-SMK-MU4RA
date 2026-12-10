/* ============================================================
   MonitoringMapelPage — Pengawas Kelas Live (Desktop Dashboard)
   Khusus role Kepsek / Pengawas Kelas & Admin.
   Menampilkan status kehadiran guru, mapel, jam pelajaran,
   dan ringkasan kehadiran siswa per kelas secara live.
   ============================================================ */

import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getMasterTimeSlots, getMonitoringClasses, getJakartaToday } from '../../services/api';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';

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
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;
    if (currentMins >= startMins && currentMins <= endMins) {
      return Number(slot.jamKe) || 1;
    }
  }
  return Number(slots.find(s => s.type === 'pelajaran')?.jamKe) || 1;
}

const STATUS_META = {
  selesai: { label: 'Absen Selesai', dot: '#10B981', border: '#A7F3D0', bg: '#ECFDF5', text: '#065F46' },
  guru_hadir: { label: 'Guru Hadir · Belum Absen', dot: '#F59E0B', border: '#FDE68A', bg: '#FFFBEB', text: '#92400E' },
  kosong: { label: 'Kelas Kosong · Menunggu Guru', dot: '#EF4444', border: '#FECACA', bg: '#FEF2F2', text: '#991B1B' },
  tidak_ada_jadwal: { label: 'Tidak Ada Jadwal', dot: '#94A3B8', border: 'var(--color-border)', bg: 'var(--color-surface)', text: 'var(--color-text-muted)' },
  jam_kosong: { label: 'Tidak Ada Jadwal', dot: '#94A3B8', border: 'var(--color-border)', bg: 'var(--color-surface)', text: 'var(--color-text-muted)' },
};

const cardStyle = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-xl)',
};

export default function MonitoringMapelPage() {
  const [selectedDay, setSelectedDay] = useState(getCurrentSchoolDay);
  const [selectedJam, setSelectedJam] = useState(1);
  const [selectedDate, setSelectedDate] = useState(getJakartaToday);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [autoDetected, setAutoDetected] = useState(false);
  const [detailItem, setDetailItem] = useState(null);

  const { data: allSlots = [] } = useQuery({
    queryKey: ['master-sesi'],
    queryFn: getMasterTimeSlots,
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
    jamKosong: items.filter(i => i.status === 'tidak_ada_jadwal' || i.status === 'jam_kosong').length,
  }), [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(item => {
      const matchStatus = statusFilter === 'all'
        || (statusFilter === 'tidak_ada_jadwal'
          ? (item.status === 'tidak_ada_jadwal' || item.status === 'jam_kosong')
          : item.status === statusFilter);
      const matchQuery = !q
        || (item.kelasName || '').toLowerCase().includes(q)
        || (item.schedule?.teacher || '').toLowerCase().includes(q)
        || (item.schedule?.subject || '').toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [items, statusFilter, search]);

  const handleSetRealtime = () => {
    setSelectedDay(getCurrentSchoolDay());
    setSelectedDate(getJakartaToday());
    setSelectedJam(detectCurrentJamKe(pelajaranSlots));
    setStatusFilter('all');
    setSearch('');
  };

  return (
    <div style={{ animation: 'fadeIn 250ms ease' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-4)', marginBottom: 'var(--space-6)' }}>
        <div>
          <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 'var(--font-weight-extrabold)', marginBottom: '4px', color: 'var(--color-text)' }}>
            Pengawas Kelas Live
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)' }}>
            Pantau guru pengajar, mata pelajaran, status absensi mapel, dan kehadiran siswa tiap kelas secara real-time.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <Button variant="secondary" size="sm" onClick={handleSetRealtime}>
            Waktu Saat Ini
          </Button>
          <Button variant="outline" size="sm" loading={isFetching && !isLoading} onClick={() => refetch()}>
            Segarkan
          </Button>
        </div>
      </div>

      {/* KPI Strip (Interactive Filter Cards) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 'var(--space-4)', marginBottom: 'var(--space-5)' }}>
        {[
          { key: 'selesai', label: 'Absen Selesai', value: summary.selesai, color: '#059669' },
          { key: 'guru_hadir', label: 'Guru Hadir (Belum Absen)', value: summary.guruHadir, color: '#D97706' },
          { key: 'kosong', label: 'Kelas Kosong', value: summary.kosong, color: '#DC2626' },
          { key: 'tidak_ada_jadwal', label: 'Tidak Ada Jadwal', value: summary.jamKosong, color: '#64748B' },
        ].map(stat => {
          const active = statusFilter === stat.key;
          return (
            <button
              key={stat.key}
              type="button"
              onClick={() => setStatusFilter(prev => (prev === stat.key ? 'all' : stat.key))}
              style={{
                ...cardStyle,
                padding: 'var(--space-4)',
                textAlign: 'left',
                cursor: 'pointer',
                border: active ? `1.5px solid ${stat.color}` : '1px solid var(--color-border)',
              }}
            >
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: '6px' }}>
                {stat.label}
              </div>
              <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: stat.color, fontVariantNumeric: 'tabular-nums' }}>
                {isLoading ? '—' : stat.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div style={{ ...cardStyle, padding: 'var(--space-4)', marginBottom: 'var(--space-6)', display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px', textTransform: 'uppercase' }}>
              Tanggal
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: 'var(--font-size-sm)', background: 'var(--color-surface)' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px', textTransform: 'uppercase' }}>
              Hari Jadwal
            </label>
            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: 'var(--font-size-sm)', background: 'var(--color-surface)' }}
            >
              {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px', textTransform: 'uppercase' }}>
              Jam Pelajaran
            </label>
            <select
              value={selectedJam}
              onChange={(e) => setSelectedJam(Number(e.target.value))}
              style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: 'var(--font-size-sm)', background: 'var(--color-surface)', fontVariantNumeric: 'tabular-nums' }}
            >
              {pelajaranSlots.length > 0 ? (
                pelajaranSlots.map(t => (
                  <option key={t.jamKe} value={t.jamKe}>Jam {t.jamKe} ({t.start} – {t.end})</option>
                ))
              ) : (
                [1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>Jam ke-{n}</option>)
              )}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kelas, guru, atau mapel..."
            style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', fontSize: 'var(--font-size-sm)', background: 'var(--color-surface)', minWidth: '220px' }}
          />
          {statusFilter !== 'all' && (
            <Button variant="ghost" size="sm" onClick={() => setStatusFilter('all')}>
              Reset Filter
            </Button>
          )}
        </div>
      </div>

      {/* Monitoring Grid */}
      {isLoading ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 'var(--space-4)' }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} style={{ ...cardStyle, padding: 'var(--space-5)', height: '140px', background: 'var(--color-border-light)' }} />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div style={{ ...cardStyle, padding: '48px 24px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-sm)' }}>
          Tidak ada kelas yang cocok dengan filter pemantauan saat ini.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 'var(--space-4)' }}>
          {filteredItems.map((item) => {
            const meta = STATUS_META[item.status] || STATUS_META.tidak_ada_jadwal;
            const att = item.attendanceSummary || { hadir: 0, izin: 0, sakit: 0, alpha: 0, recorded: item.absenCount ?? item.absensiCount ?? 0 };
            const totalStudents = item.totalStudents || 0;
            const clickable = Boolean(item.schedule);

            return (
              <div
                key={item.kelasId}
                onClick={() => clickable && setDetailItem(item)}
                role={clickable ? 'button' : undefined}
                tabIndex={clickable ? 0 : undefined}
                onKeyDown={(e) => {
                  if (clickable && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setDetailItem(item);
                  }
                }}
                style={{
                  background: meta.bg,
                  border: `1px solid ${meta.border}`,
                  borderRadius: 'var(--radius-xl)',
                  padding: 'var(--space-5)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 'var(--space-3)',
                  cursor: clickable ? 'pointer' : 'default',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, color: 'var(--color-text)' }}>
                    {item.kelasName}
                  </div>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 700, color: meta.text }}>
                    <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: meta.dot }} />
                    {meta.label}
                  </span>
                </div>

                {item.schedule ? (
                  <div>
                    <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 700, color: meta.text, marginBottom: '4px' }}>
                      {item.schedule.subject}
                    </div>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                      {item.schedule.teacher} · Ruang {item.schedule.room || '—'}
                    </div>
                    <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: `1px solid ${meta.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', fontVariantNumeric: 'tabular-nums' }}>
                      {att.recorded > 0 ? (
                        <span style={{ color: '#065F46', fontWeight: 600 }}>
                          Hadir {att.hadir}/{totalStudents || att.recorded} · I {att.izin} · S {att.sakit} · A {att.alpha}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)' }}>
                          {totalStudents} siswa · Belum ada rekap absen
                        </span>
                      )}
                      <span style={{ color: meta.text, fontWeight: 600 }}>Detail →</span>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                    Tidak ada jadwal pelajaran pada jam ke-{selectedJam}.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Inspection Modal */}
      <Modal
        isOpen={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem ? `Detail Pengawasan — ${detailItem.kelasName}` : 'Detail Kelas'}
        size="md"
      >
        {detailItem && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <div style={{ padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
              <div style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, color: 'var(--color-text)' }}>
                {detailItem.schedule?.subject}
              </div>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>
                Guru: <strong>{detailItem.schedule?.teacher}</strong> · Ruang {detailItem.schedule?.room || '—'} · Jam ke-{selectedJam} ({selectedDay}, {selectedDate})
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
              {[
                { label: 'Hadir', value: detailItem.attendanceSummary?.hadir ?? 0, color: '#059669', bg: '#ECFDF5' },
                { label: 'Izin', value: detailItem.attendanceSummary?.izin ?? 0, color: '#2563EB', bg: '#EFF6FF' },
                { label: 'Sakit', value: detailItem.attendanceSummary?.sakit ?? 0, color: '#D97706', bg: '#FFFBEB' },
                { label: 'Alpha', value: detailItem.attendanceSummary?.alpha ?? 0, color: '#DC2626', bg: '#FEF2F2' },
              ].map(stat => (
                <div key={stat.label} style={{ background: stat.bg, borderRadius: 'var(--radius-lg)', padding: '12px 8px', textAlign: 'center' }}>
                  <div style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, color: stat.color, fontVariantNumeric: 'tabular-nums' }}>
                    {stat.value}
                  </div>
                  <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>

            <div>
              <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', marginBottom: '8px' }}>
                Daftar Siswa Tidak Hadir ({detailItem.absentStudents?.length || 0})
              </div>
              {(detailItem.attendanceSummary?.recorded ?? 0) === 0 ? (
                <div style={{ padding: '14px', borderRadius: 'var(--radius-lg)', background: 'var(--color-bg)', fontSize: 'var(--font-size-sm)', color: 'var(--color-text-muted)' }}>
                  Absensi mapel belum diinput oleh guru pengampu pada sesi ini.
                </div>
              ) : (detailItem.absentStudents || []).length === 0 ? (
                <div style={{ padding: '14px', borderRadius: 'var(--radius-lg)', background: '#ECFDF5', fontSize: 'var(--font-size-sm)', color: '#065F46', fontWeight: 600 }}>
                  Seluruh siswa tercatat hadir di kelas ini.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {detailItem.absentStudents.map((st, idx) => (
                    <div
                      key={st.studentId || idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--color-border)',
                        fontSize: 'var(--font-size-sm)',
                      }}
                    >
                      <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{st.studentName}</span>
                      <span style={{
                        fontSize: 'var(--font-size-xs)',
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

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="secondary" size="sm" onClick={() => setDetailItem(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
