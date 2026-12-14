/* ============================================================
   MobileAbsenPiketPage.jsx — Input Absen Piket Web Client
   Khusus Guru Piket, Staff, dan Admin. Session-scoped + Conflict-safe.
   ============================================================ */

import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getClasses, getStudents, getAttendance, saveAttendance, getJakartaToday } from '../../services/api';
import { invalidateAttendanceQueries } from '../../hooks/useRealtimeSync';
import Toast from '../../components/ui/Toast';

const STATUS_OPTS = [
  { key: 'hadir', label: 'H', full: 'Hadir', bg: '#047857' },
  { key: 'izin', label: 'I', full: 'Izin', bg: '#1D4ED8' },
  { key: 'sakit', label: 'S', full: 'Sakit', bg: '#B45309' },
  { key: 'alpha', label: 'A', full: 'Alpha', bg: '#B91C1C' },
];

export default function MobileAbsenPiketPage() {
  const queryClient = useQueryClient();
  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => getJakartaToday());
  const [sesi, setSesi] = useState('pagi');

  const [students, setStudents] = useState([]);
  const [attendancePagi, setAttendancePagi] = useState({});
  const [attendanceSore, setAttendanceSore] = useState({});
  const [recordMeta, setRecordMeta] = useState({});

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [conflictMsg, setConflictMsg] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    getClasses().then((list) => {
      setClasses(list);
      if (list.length > 0) setSelectedClass(list[0].name);
    });
  }, []);

  useEffect(() => {
    if (!selectedClass) return;
    let active = true;
    setLoading(true);
    setConflictMsg('');

    Promise.all([
      getStudents(selectedClass),
      getAttendance(selectedClass, selectedDate),
    ]).then(([studentList, attList]) => {
      if (!active) return;
      setStudents(studentList);
      const pagi = {};
      const sore = {};
      const meta = {};
      studentList.forEach((s) => {
        const existing = attList.find((a) => a.studentId === s.id);
        pagi[s.id] = existing?.statusPagi || 'hadir';
        sore[s.id] = existing?.statusSore || 'hadir';
        meta[s.id] = {
          updatedAt: existing?.updatedAt || null,
          statusPagi: existing?.statusPagi || null,
          statusSore: existing?.statusSore || null,
        };
      });
      setAttendancePagi(pagi);
      setAttendanceSore(sore);
      setRecordMeta(meta);
      setLoading(false);
    });

    return () => { active = false; };
  }, [selectedClass, selectedDate, reloadTick]);

  const setStudentStatus = (studentId, status) => {
    if (sesi === 'pagi') {
      setAttendancePagi((prev) => ({ ...prev, [studentId]: status }));
    } else {
      setAttendanceSore((prev) => ({ ...prev, [studentId]: status }));
    }
  };

  const handleSave = async () => {
    if (students.length === 0) return;
    setSubmitting(true);
    setConflictMsg('');

    const records = students.map((s) => {
      const meta = recordMeta[s.id] || {};
      return {
        studentId: s.id,
        studentName: s.name,
        class: selectedClass,
        date: selectedDate,
        ...(sesi === 'pagi'
          ? { statusPagi: attendancePagi[s.id], expectedStatusPagi: meta.statusPagi }
          : { statusSore: attendanceSore[s.id], expectedStatusSore: meta.statusSore }),
        expectedUpdatedAt: meta.updatedAt || null,
      };
    });

    const res = await saveAttendance(records, { session: sesi });
    setSubmitting(false);

    if (res.success) {
      if (Array.isArray(res.records)) {
        setRecordMeta((prev) => {
          const next = { ...prev };
          res.records.forEach((r) => {
            next[r.studentId] = {
              updatedAt: r.updatedAt || new Date().toISOString(),
              statusPagi: r.statusPagi || null,
              statusSore: r.statusSore || null,
            };
          });
          return next;
        });
      }
      invalidateAttendanceQueries(queryClient);
      setToast({ message: `Absen piket ${sesi} (${selectedClass}) tersimpan.`, type: 'success' });
    } else if (res.conflict) {
      setConflictMsg(res.error || 'Data sesi ini baru saja diubah petugas piket lain.');
      setToast({ message: 'Konflik data terdeteksi. Muat ulang data terbaru.', type: 'error' });
    } else {
      setToast({ message: res.error || 'Gagal menyimpan absensi piket.', type: 'error' });
    }
  };

  return (
    <div style={{ padding: '20px 16px 32px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div>
        <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.02em', margin: '0 0 3px' }}>
          Absensi Piket Pagi & Sore
        </h1>
        <p style={{ fontSize: '13px', color: '#64748B', margin: 0 }}>
          Input sesi pagi dan sore terpisah sehingga aman digunakan bersamaan.
        </p>
      </div>

      {/* Controls Surface */}
      <section className="sia-client-surface" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <div>
            <label htmlFor="piket-class" style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '5px' }}>
              Kelas
            </label>
            <select
              id="piket-class"
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              style={{
                width: '100%',
                minHeight: '44px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#0F172A',
                fontSize: '13.5px',
                fontWeight: 600,
              }}
            >
              {classes.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="piket-date" style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '5px' }}>
              Tanggal
            </label>
            <input
              id="piket-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{
                width: '100%',
                minHeight: '44px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#0F172A',
                fontSize: '13.5px',
                fontVariantNumeric: 'tabular-nums',
              }}
            />
          </div>
        </div>

        {/* Segmented Session Control */}
        <div
          role="tablist"
          aria-label="Pilih sesi piket"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '4px',
            padding: '4px',
            borderRadius: '10px',
            background: '#F1F5F9',
          }}
        >
          {['pagi', 'sore'].map((s) => {
            const active = sesi === s;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSesi(s)}
                style={{
                  minHeight: '40px',
                  borderRadius: '8px',
                  border: 'none',
                  background: active ? '#FFFFFF' : 'transparent',
                  color: active ? '#0F172A' : '#475569',
                  boxShadow: active ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
                  fontSize: '13.5px',
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  transition: 'background-color 150ms ease, color 150ms ease',
                }}
              >
                {s === 'pagi' ? 'Sesi Pagi' : 'Sesi Sore'}
              </button>
            );
          })}
        </div>
      </section>

      {/* Conflict Alert */}
      {conflictMsg && (
        <div
          role="alert"
          style={{
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: '12px',
            padding: '14px 16px',
            color: '#991B1B',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <span>{conflictMsg}</span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            style={{
              alignSelf: 'flex-start',
              minHeight: '40px',
              padding: '0 14px',
              borderRadius: '8px',
              border: 'none',
              background: '#B91C1C',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Muat Ulang Data Terbaru
          </button>
        </div>
      )}

      {/* Student Attendance Rows (Single surface, hairline dividers, no nested boxes) */}
      <section className="sia-client-surface" style={{ overflow: 'hidden' }}>
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid #EEF1F5',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '12.5px',
            color: '#64748B',
          }}
        >
          <span>Daftar Siswa · {selectedClass || '—'}</span>
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>H: Hadir · I: Izin · S: Sakit · A: Alpha</span>
        </div>

        {loading ? (
          <div style={{ padding: '28px 16px', textAlign: 'center', fontSize: '13.5px', color: '#64748B' }}>
            Memuat daftar siswa...
          </div>
        ) : students.length === 0 ? (
          <div style={{ padding: '28px 16px', textAlign: 'center', fontSize: '13.5px', color: '#64748B' }}>
            Belum ada siswa aktif di kelas ini.
          </div>
        ) : (
          students.map((s, idx) => {
            const current = sesi === 'pagi' ? attendancePagi[s.id] : attendanceSore[s.id];
            return (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '12px 16px',
                  borderBottom: idx < students.length - 1 ? '1px solid #EEF1F5' : 'none',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: '#0F172A',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {idx + 1}. {s.name}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' }}>
                    {s.nis || s.nomor || '-'}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                  {STATUS_OPTS.map((opt) => {
                    const active = current === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-label={`${s.name}: ${opt.full}`}
                        aria-pressed={active}
                        onClick={() => setStudentStatus(s.id, opt.key)}
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '8px',
                          border: active ? 'none' : '1px solid #CBD5E1',
                          background: active ? opt.bg : '#FFFFFF',
                          color: active ? '#FFFFFF' : '#475569',
                          fontSize: '13px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          transition: 'background-color 120ms ease, color 120ms ease',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Primary Save CTA */}
      <button
        type="button"
        disabled={submitting || loading || students.length === 0}
        onClick={handleSave}
        style={{
          width: '100%',
          minHeight: '48px',
          padding: '0 20px',
          borderRadius: '10px',
          border: 'none',
          background: submitting || loading || students.length === 0 ? '#CBD5E1' : '#1D4ED8',
          color: submitting || loading || students.length === 0 ? '#64748B' : '#FFFFFF',
          fontSize: '14.5px',
          fontWeight: 600,
          cursor: submitting || loading || students.length === 0 ? 'not-allowed' : 'pointer',
          transition: 'opacity 150ms ease',
        }}
      >
        {submitting ? 'Menyimpan...' : `Simpan Absen Piket (${sesi === 'pagi' ? 'Sesi Pagi' : 'Sesi Sore'})`}
      </button>
    </div>
  );
}
