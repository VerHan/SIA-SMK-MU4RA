/* ============================================================
   MobileAbsenMapelPage.jsx — Absen per Mata Pelajaran (Mobile)
   Tersinkronisasi dengan Penugasan Mengajar (Mapel + Kelas)
   dan tanggal WIB (Asia/Jakarta).
   ============================================================ */

import { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { invalidateAttendanceQueries } from '../../hooks/useRealtimeSync';
import {
  getSchedule,
  getStudents,
  saveSubjectAttendance,
  getSubjectAttendance,
  getJakartaToday,
} from '../../services/api';
import { DAYS } from '../../config/constants';
import Toast from '../../components/ui/Toast';

const STATUS_OPTIONS = [
  { value: 'hadir', label: 'Hadir', color: '#059669', bg: '#ECFDF5', border: '#A7F3D0' },
  { value: 'izin', label: 'Izin', color: '#2563EB', bg: '#EFF6FF', border: '#BFDBFE' },
  { value: 'sakit', label: 'Sakit', color: '#D97706', bg: '#FFFBEB', border: '#FDE68A' },
  { value: 'alpha', label: 'Alpha', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
];

function isPairAssigned(assignments, { subjectId, subject, kelasId, kelasName }) {
  if (!Array.isArray(assignments) || assignments.length === 0) return true;
  const subNorm = String(subject || '').trim().toLowerCase();
  const clsNorm = String(kelasName || '').trim().toLowerCase();
  return assignments.some(a => {
    const matchSub = (subjectId && a.subjectId && String(a.subjectId) === String(subjectId))
      || (subNorm && String(a.subjectName || '').trim().toLowerCase() === subNorm);
    const matchCls = (kelasId && a.kelasId && String(a.kelasId) === String(kelasId))
      || (clsNorm && String(a.kelasName || '').trim().toLowerCase() === clsNorm);
    return matchSub && matchCls;
  });
}

export default function MobileAbsenMapelPage() {
  const { user, teachingAssignments } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const hasScopedAssignments = !isAdmin && teachingAssignments.length > 0;

  const todayIdx = new Date().getDay();
  const todayName = DAYS[todayIdx - 1] || 'Senin';
  const todayDate = getJakartaToday();

  const [schedule, setSchedule] = useState([]);
  const [selectedSched, setSelectedSched] = useState(null);
  const [selectedJamKe, setSelectedJamKe] = useState(1);
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [toast, setToast] = useState(null);
  const [step, setStep] = useState(1); // 1: pilih kelas/mapel, 2: input absen

  useEffect(() => {
    let active = true;
    getSchedule(todayName).then(data => {
      if (!active) return;
      const list = Array.isArray(data) ? data : [];
      const myClasses = list.filter(s => {
        if (isAdmin) return true;
        const matchTeacher = (user?.teacherId && s.teacherId && String(s.teacherId) === String(user.teacherId))
          || (s.teacher && user?.name && s.teacher === user.name);
        if (!matchTeacher) return false;
        if (hasScopedAssignments) {
          return isPairAssigned(teachingAssignments, {
            subjectId: s.subjectId,
            subject: s.subject,
            kelasId: s.kelasId,
            kelasName: s.class,
          });
        }
        return true;
      }).sort((a, b) => (a.jamKe || 0) - (b.jamKe || 0));
      setSchedule(myClasses);
    }).catch(() => {});
    return () => { active = false; };
  }, [user?.name, user?.teacherId, isAdmin, hasScopedAssignments, teachingAssignments, todayName]);

  const assignmentCards = useMemo(() => {
    if (!hasScopedAssignments) return [];
    return teachingAssignments.map(a => ({
      id: `assign_${a.subjectId}_${a.kelasId}`,
      subject: a.subjectName || 'Mata Pelajaran',
      subjectId: a.subjectId,
      class: a.kelasName || 'Kelas',
      kelasId: a.kelasId,
      jamKe: 1,
      fromAssignment: true,
    }));
  }, [hasScopedAssignments, teachingAssignments]);

  const handleSelectClass = async (sched) => {
    setSelectedSched(sched);
    setSelectedJamKe(Number(sched.jamKe) || 1);
    setLoading(true);
    setSaved(false);
    setStep(2);
    try {
      const [studs, existingAbsen] = await Promise.all([
        getStudents(sched.class),
        getSubjectAttendance(sched.class),
      ]);
      const studentList = Array.isArray(studs) ? studs : [];
      const absenList = Array.isArray(existingAbsen) ? existingAbsen : [];
      setStudents(studentList);
      const initAtt = {};
      studentList.forEach(s => {
        const existing = absenList.find(a =>
          a.studentId === s.id
          && a.date === todayDate
          && a.subject === sched.subject
          && (!sched.jamKe || Number(a.jamKe) === Number(sched.jamKe))
        );
        initAtt[s.id] = existing?.status || 'hadir';
      });
      setAttendance(initAtt);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedSched || students.length === 0) return;
    setSaving(true);
    const records = students.map(s => ({
      studentId: s.id,
      studentName: s.name,
      class: selectedSched.class,
      kelasId: selectedSched.kelasId || undefined,
      date: todayDate,
      subject: selectedSched.subject,
      mapelId: selectedSched.subjectId || undefined,
      jamKe: Number(selectedJamKe) || 1,
      status: attendance[s.id] || 'hadir',
      guruId: user?.teacherId || user?.id,
    }));
    const res = await saveSubjectAttendance(records);
    setSaving(false);
    if (res?.success !== false) {
      invalidateAttendanceQueries(queryClient);
      setSaved(true);
      setToast({ message: 'Absensi mata pelajaran berhasil disimpan.', type: 'success' });
    } else {
      setToast({ message: res?.error || 'Gagal menyimpan absensi mapel.', type: 'error' });
    }
  };

  if (step === 2 && selectedSched) {
    return (
      <div style={{ padding: '12px 16px 28px', animation: 'fadeInUp 0.25s ease' }}>
        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

        <button
          type="button"
          onClick={() => setStep(1)}
          style={{
            minHeight: '44px',
            background: 'none',
            border: 'none',
            color: '#2563EB',
            fontSize: '14px',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0 4px',
            marginBottom: '6px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          ← Pilih Kelas Lain
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '14px' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: '0 0 2px' }}>
              {selectedSched.subject}
            </h2>
            <p style={{ fontSize: '12px', color: '#64748B', margin: 0, fontVariantNumeric: 'tabular-nums' }}>
              Kelas {selectedSched.class} · {todayDate}
            </p>
          </div>
          <select
            value={selectedJamKe}
            onChange={(e) => setSelectedJamKe(Number(e.target.value))}
            aria-label="Pilih jam ke"
            style={{
              minHeight: '40px',
              padding: '0 10px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              fontSize: '12px',
              fontWeight: 700,
              color: '#0F172A',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map(j => (
              <option key={j} value={j}>Jam ke-{j}</option>
            ))}
          </select>
        </div>

        {saved && (
          <div style={{
            padding: '12px 14px',
            borderRadius: '12px',
            marginBottom: '12px',
            background: '#ECFDF5',
            border: '1px solid #A7F3D0',
            fontSize: '13px',
            color: '#065F46',
            fontWeight: 600,
          }}>
            Absensi berhasil disimpan dan tersinkronisasi real-time.
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', color: '#64748B', padding: '40px 0', fontSize: '14px' }}>
            Memuat daftar siswa...
          </div>
        ) : students.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#64748B', padding: '32px 16px', background: '#FFFFFF', borderRadius: '14px', border: '1px solid #E2E8F0', fontSize: '13px' }}>
            Belum ada data siswa di kelas {selectedSched.class}.
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              {students.map((stu, i) => (
                <div key={stu.id} style={{
                  padding: '12px 14px',
                  borderRadius: '14px',
                  background: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '10px',
                      background: '#EEF2FF',
                      color: '#4F46E5',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontWeight: 700,
                      flexShrink: 0,
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {i + 1}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: '14px', fontWeight: 600, color: '#0F172A', margin: 0 }}>{stu.name}</p>
                      <p style={{ fontSize: '11px', color: '#64748B', margin: 0, fontVariantNumeric: 'tabular-nums' }}>
                        NIS: {stu.nis || '-'}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                    {STATUS_OPTIONS.map(opt => {
                      const active = attendance[stu.id] === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setAttendance(prev => ({ ...prev, [stu.id]: opt.value }))}
                          style={{
                            minHeight: '40px',
                            borderRadius: '10px',
                            fontSize: '12px',
                            fontWeight: active ? 700 : 500,
                            cursor: 'pointer',
                            background: active ? opt.bg : '#F8FAFC',
                            border: `1.5px solid ${active ? opt.color : '#E2E8F0'}`,
                            color: active ? opt.color : '#64748B',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              style={{
                width: '100%',
                minHeight: '50px',
                borderRadius: '14px',
                background: '#4F46E5',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '15px',
                fontWeight: 700,
                cursor: saving ? 'not-allowed' : 'pointer',
              }}
            >
              {saving ? 'Menyimpan...' : 'Simpan Absensi Mapel'}
            </button>
          </>
        )}

        <style>{`@keyframes fadeInUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }`}</style>
      </div>
    );
  }

  return (
    <div style={{ padding: '14px 16px 28px', animation: 'fadeInUp 0.25s ease' }}>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0F172A', margin: '0 0 4px' }}>
        Absen Mata Pelajaran
      </h2>
      <p style={{ fontSize: '13px', color: '#64748B', margin: '0 0 16px' }}>
        Jadwal hari {todayName} ({todayDate})
      </p>

      {/* Jadwal Hari Ini */}
      {schedule.length > 0 ? (
        <div style={{ marginBottom: '20px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '8px' }}>
            Jadwal Mengajar Hari Ini
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {schedule.map((sched, i) => (
              <button
                key={sched.id || i}
                type="button"
                onClick={() => handleSelectClass(sched)}
                style={{
                  minHeight: '68px',
                  padding: '12px 14px',
                  borderRadius: '14px',
                  textAlign: 'left',
                  background: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <div style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  flexShrink: 0,
                  background: '#4F46E5',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  <span style={{ fontSize: '9px', color: 'rgba(255,255,255,0.8)' }}>Jam</span>
                  <span style={{ fontSize: '16px', fontWeight: 800, color: '#FFFFFF', lineHeight: 1 }}>
                    {sched.jamKe || i + 1}
                  </span>
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <p style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A', margin: '0 0 2px' }}>{sched.subject}</p>
                  <p style={{ fontSize: '12px', color: '#64748B', margin: 0 }}>
                    Kelas {sched.class}{sched.room ? ` · Ruang ${sched.room}` : ''}
                  </p>
                </div>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div style={{
          textAlign: 'center',
          padding: '24px 16px',
          borderRadius: '14px',
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          marginBottom: '18px',
        }}>
          <p style={{ color: '#475569', fontSize: '14px', fontWeight: 600, margin: '0 0 4px' }}>
            Tidak ada jadwal tertera hari {todayName}
          </p>
          <p style={{ color: '#94A3B8', fontSize: '12px', margin: 0 }}>
            {assignmentCards.length > 0
              ? 'Pilih dari daftar Mapel & Kelas yang Anda ampu di bawah ini.'
              : 'Hubungi admin apabila penugasan kelas atau jadwal belum terdaftar.'}
          </p>
        </div>
      )}

      {/* Daftar Penugasan Mapel + Kelas (Multi-Subject / Shared-Subject Isolation) */}
      {assignmentCards.length > 0 && (
        <div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#4F46E5', textTransform: 'uppercase', marginBottom: '8px' }}>
            Kelas & Mapel yang Anda Ampu ({assignmentCards.length})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
            {assignmentCards.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectClass(item)}
                style={{
                  minHeight: '72px',
                  padding: '12px',
                  borderRadius: '14px',
                  textAlign: 'left',
                  background: '#FFFFFF',
                  border: '1px solid #C7D2FE',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: '3px',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>{item.class}</span>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#4F46E5' }}>{item.subject}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <style>{`@keyframes fadeInUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }`}</style>
    </div>
  );
}
