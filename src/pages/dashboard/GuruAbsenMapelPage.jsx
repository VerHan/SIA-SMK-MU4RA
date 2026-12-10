/* ============================================================
   GuruAbsenMapelPage.jsx — Input Absen Mata Pelajaran (Desktop)
   Tersinkronisasi dengan Penugasan Mengajar (Mapel + Kelas) guru.
   ============================================================ */

import { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getStudents,
  getClasses,
  getSubjects,
  saveSubjectAttendance,
  getMasterTimeSlots,
  getSchedule,
  getAcademicCalendarByDate,
  getJakartaToday,
} from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { invalidateAttendanceQueries } from '../../hooks/useRealtimeSync';
import Card from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Button from '../../components/ui/Button';
import Toast from '../../components/ui/Toast';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

export default function GuruAbsenMapelPage() {
  const { user, teachingAssignments } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const hasScopedAssignments = !isAdmin && teachingAssignments.length > 0;

  const [allClasses, setAllClasses] = useState([]);
  const [allSubjects, setAllSubjects] = useState([]);
  const [students, setStudents] = useState([]);

  const [selectedClass, setSelectedClass] = useState('');
  const [selectedDate, setSelectedDate] = useState(getJakartaToday);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedJamKe, setSelectedJamKe] = useState(1);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);

  const [jamKeOptions, setJamKeOptions] = useState([1, 2, 3, 4, 5, 6, 7, 8]);
  const [autoLocked, setAutoLocked] = useState(false);
  const [calendarEvent, setCalendarEvent] = useState(null);
  const [attendanceInput, setAttendanceInput] = useState({});

  /* Available subjects strictly scoped to teachingAssignments for non-admin teachers */
  const availableSubjects = useMemo(() => {
    if (!hasScopedAssignments) {
      return allSubjects.map(s => ({ id: s.id, name: s.nama || s.name }));
    }
    const map = new Map();
    for (const a of teachingAssignments) {
      const subObj = allSubjects.find(s => String(s.id) === String(a.subjectId));
      const name = a.subjectName || subObj?.nama || subObj?.name;
      if (name && !map.has(String(a.subjectId))) {
        map.set(String(a.subjectId), { id: a.subjectId, name });
      }
    }
    return Array.from(map.values());
  }, [hasScopedAssignments, teachingAssignments, allSubjects]);

  /* Available classes reactively filtered by selectedSubject when teacher has scoped assignments */
  const availableClasses = useMemo(() => {
    if (!hasScopedAssignments) return allClasses;
    const subNorm = String(selectedSubject || '').trim().toLowerCase();
    const matchingAssignments = subNorm
      ? teachingAssignments.filter(a => String(a.subjectName || '').trim().toLowerCase() === subNorm)
      : teachingAssignments;

    const allowedIds = new Set(matchingAssignments.map(a => String(a.kelasId)));
    const allowedNames = new Set(matchingAssignments.map(a => String(a.kelasName || '').trim().toLowerCase()));
    const filtered = allClasses.filter(c =>
      allowedIds.has(String(c.id)) || allowedNames.has(String(c.name || '').trim().toLowerCase())
    );
    if (filtered.length > 0) return filtered;
    return matchingAssignments.map(a => ({ id: a.kelasId, name: a.kelasName }));
  }, [hasScopedAssignments, teachingAssignments, allClasses, selectedSubject]);

  useEffect(() => {
    let active = true;
    async function loadInitialData() {
      const [classesData, subjectsData, timeSlots] = await Promise.all([
        getClasses(),
        getSubjects(),
        getMasterTimeSlots(),
      ]);
      if (!active) return;

      const clsList = Array.isArray(classesData) ? classesData : [];
      const subList = Array.isArray(subjectsData) ? subjectsData : [];
      const slotList = Array.isArray(timeSlots) ? timeSlots : [];

      setAllClasses(clsList);
      setAllSubjects(subList);
      const jams = slotList.filter(t => t.jamKe).map(t => Number(t.jamKe));
      if (jams.length > 0) setJamKeOptions(jams);

      // Auto-select from today's schedule matching current teacher
      const now = new Date();
      const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const today = days[now.getDay()] || 'Senin';
      const schedules = await getSchedule(today);
      if (!active) return;

      const currentTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const activeSlot = slotList.find(slot => slot.jamKe && currentTimeStr >= slot.start && currentTimeStr <= slot.end);

      const mySchedule = (Array.isArray(schedules) ? schedules : []).find(s => {
        const matchTime = activeSlot ? Number(s.jamKe) === Number(activeSlot.jamKe) : true;
        if (!matchTime) return false;
        if (isAdmin) return true;
        return (user?.teacherId && String(s.teacherId) === String(user.teacherId))
          || (user?.name && s.teacher === user.name);
      });

      if (mySchedule && activeSlot) {
        setSelectedJamKe(Number(activeSlot.jamKe));
        setSelectedSubject(mySchedule.subject);
        setSelectedClass(mySchedule.class);
        setAutoLocked(true);
      } else if (hasScopedAssignments && teachingAssignments[0]) {
        setSelectedSubject(teachingAssignments[0].subjectName || '');
        setSelectedClass(teachingAssignments[0].kelasName || '');
      } else {
        if (subList[0]) setSelectedSubject(subList[0].nama || subList[0].name || '');
        if (clsList[0]) setSelectedClass(clsList[0].name || '');
      }
    }
    loadInitialData();
    return () => { active = false; };
  }, [isAdmin, hasScopedAssignments, teachingAssignments, user?.teacherId, user?.name]);

  /* Keep selectedClass valid when selectedSubject changes for scoped teachers */
  useEffect(() => {
    if (!hasScopedAssignments || availableClasses.length === 0) return;
    const exists = availableClasses.some(c => c.name === selectedClass);
    if (!exists) {
      setSelectedClass(availableClasses[0].name);
    }
  }, [hasScopedAssignments, availableClasses, selectedClass]);

  useEffect(() => {
    let active = true;
    async function checkCalendarAndLoadStudents() {
      setLoading(true);
      const event = await getAcademicCalendarByDate(selectedDate);
      if (!active) return;

      let isBlocked = false;
      if (event) {
        if (event.isFullDay || (selectedJamKe >= event.jamMulai && selectedJamKe <= event.jamSelesai)) {
          setCalendarEvent(event);
          isBlocked = true;
        } else {
          setCalendarEvent(null);
        }
      } else {
        setCalendarEvent(null);
      }

      if (selectedClass && !isBlocked) {
        const data = await getStudents(selectedClass);
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        setStudents(list);
        const initial = {};
        list.forEach(s => { initial[s.id] = 'hadir'; });
        setAttendanceInput(initial);
      } else {
        setStudents([]);
      }
      setLoading(false);
    }
    checkCalendarAndLoadStudents();
    return () => { active = false; };
  }, [selectedClass, selectedDate, selectedSubject, selectedJamKe]);

  const handleStatusChange = (studentId, status) => {
    setAttendanceInput(prev => ({ ...prev, [studentId]: status }));
  };

  const handleSave = async () => {
    if (!selectedClass || !selectedSubject || students.length === 0) {
      setToast({ type: 'error', message: 'Pilih mata pelajaran dan kelas yang valid terlebih dahulu.' });
      return;
    }
    setSubmitting(true);

    const subjectObj = availableSubjects.find(s => s.name === selectedSubject);
    const classObj = availableClasses.find(c => c.name === selectedClass);

    const records = students.map(s => ({
      studentId: s.id,
      studentName: s.name,
      class: selectedClass,
      kelasId: classObj?.id || undefined,
      date: selectedDate,
      subject: selectedSubject,
      mapelId: subjectObj?.id || undefined,
      jamKe: selectedJamKe,
      status: attendanceInput[s.id] || 'hadir',
      guruId: user?.teacherId || user?.id,
    }));

    const res = await saveSubjectAttendance(records);
    setSubmitting(false);

    if (res.success) {
      invalidateAttendanceQueries(queryClient);
      setToast({ type: 'success', message: 'Absensi Mata Pelajaran berhasil disimpan!' });
    } else {
      setToast({ type: 'error', message: res.error || 'Gagal menyimpan absensi mapel.' });
    }
  };

  const StatusButton = ({ status, currentStatus, onClick }) => {
    const isSelected = status === currentStatus;
    const colors = {
      hadir: { bg: '#10B981', color: '#fff' },
      izin: { bg: '#3B82F6', color: '#fff' },
      sakit: { bg: '#F59E0B', color: '#fff' },
      alpha: { bg: '#EF4444', color: '#fff' },
    };

    return (
      <button
        type="button"
        onClick={onClick}
        style={{
          padding: '5px 10px',
          borderRadius: '6px',
          fontSize: '12px',
          fontWeight: isSelected ? 700 : 500,
          border: '1px solid',
          borderColor: isSelected ? colors[status].bg : 'var(--color-border)',
          background: isSelected ? colors[status].bg : 'transparent',
          color: isSelected ? colors[status].color : 'var(--color-text)',
          cursor: 'pointer',
          opacity: isSelected ? 1 : 0.65,
        }}
      >
        {status.toUpperCase()}
      </button>
    );
  };

  const columns = [
    { key: 'no', label: 'No', width: '50px', render: (_, __, i) => i + 1 },
    { key: 'name', label: 'Nama Siswa', cellStyle: { fontWeight: 'var(--font-weight-medium)' } },
    { key: 'nis', label: 'NIS / NISN', render: (val, row) => `${row.nis || '-'} / ${row.nisn || '-'}`, width: '160px' },
    {
      key: 'input',
      label: 'Input Kehadiran',
      width: '300px',
      render: (_, row) => (
        <div style={{ display: 'flex', gap: '6px' }}>
          {['hadir', 'izin', 'sakit', 'alpha'].map(status => (
            <StatusButton
              key={status}
              status={status}
              currentStatus={attendanceInput[row.id]}
              onClick={() => handleStatusChange(row.id, status)}
            />
          ))}
        </div>
      ),
    },
  ];

  return (
    <div style={{ animation: 'fadeIn 300ms ease' }}>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
        <div>
          <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 'var(--font-weight-extrabold)' }}>
            Input Absen Mata Pelajaran
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', marginTop: '4px', fontSize: 'var(--font-size-sm)' }}>
            {hasScopedAssignments
              ? `Menampilkan khusus ${teachingAssignments.length} pasangan Mata Pelajaran & Kelas yang Anda ampu.`
              : 'Input presensi siswa per jam pelajaran pada kelas yang diajar.'}
          </p>
          {autoLocked && !calendarEvent && (
            <div style={{ display: 'inline-block', marginTop: '8px', padding: '4px 10px', background: '#ECFDF5', color: '#059669', fontSize: '11px', borderRadius: '6px', fontWeight: 700 }}>
              Kelas terdeteksi otomatis dari Jadwal saat ini
            </div>
          )}
          {calendarEvent && (
            <div style={{ display: 'inline-block', marginTop: '8px', padding: '6px 12px', background: '#FEF2F2', color: '#DC2626', fontSize: '12px', borderRadius: '6px', border: '1px solid #FCA5A5', fontWeight: 700 }}>
              Agenda: {calendarEvent.judul} ({calendarEvent.keterangan}). Anda tidak perlu mengisi absensi.
            </div>
          )}
        </div>
        <Button onClick={handleSave} loading={submitting} disabled={!!calendarEvent || students.length === 0}>
          Simpan Absensi
        </Button>
      </div>

      <Card style={{ marginBottom: 'var(--space-6)', border: autoLocked ? '1px solid #10B981' : '1px solid var(--color-border)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 'var(--space-4)', alignItems: 'flex-end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Mata Pelajaran</label>
            <select
              value={selectedSubject}
              onChange={(e) => { setSelectedSubject(e.target.value); setAutoLocked(false); }}
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)', background: 'var(--color-surface)',
              }}
            >
              {availableSubjects.map(s => (
                <option key={s.id || s.name} value={s.name}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Kelas</label>
            <select
              value={selectedClass}
              onChange={(e) => { setSelectedClass(e.target.value); setAutoLocked(false); }}
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)', background: 'var(--color-surface)',
              }}
            >
              {availableClasses.map(c => (
                <option key={c.id || c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Tanggal</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => { setSelectedDate(e.target.value); setAutoLocked(false); }}
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)', background: 'var(--color-surface)',
              }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Jam Ke-</label>
            <select
              value={selectedJamKe}
              onChange={(e) => { setSelectedJamKe(Number(e.target.value)); setAutoLocked(false); }}
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)', background: 'var(--color-surface)',
              }}
            >
              {jamKeOptions.map(j => <option key={j} value={j}>Jam ke-{j}</option>)}
            </select>
          </div>
        </div>
      </Card>

      <Card padding="0">
        {loading ? (
          <LoadingSpinner message="Memuat data siswa..." />
        ) : calendarEvent ? (
          <div style={{ padding: 'var(--space-8)', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
            <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 'bold', color: 'var(--color-text)' }}>
              Jadwal Diliburkan / Dialihkan
            </h3>
            <p style={{ marginTop: 'var(--space-2)' }}>
              Terdapat agenda: <strong>{calendarEvent.judul}</strong>. Tidak ada kelas pada sesi ini.
            </p>
          </div>
        ) : (
          <Table columns={columns} data={students} emptyMessage="Tidak ada siswa di kelas ini." />
        )}
      </Card>
    </div>
  );
}
