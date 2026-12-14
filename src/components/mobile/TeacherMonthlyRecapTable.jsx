/* ============================================================
   TeacherMonthlyRecapTable.jsx — Rekap Kehadiran Bulanan Guru
   Gaya tabel Excel (H / I / S / A + Persentase + Jam Masuk/Pulang)
   Sangat ringan bagi server:
   - Hanya 1 query bulanan terindeks (?month=YYYY-MM&teacherId=...)
   - Cache React Query 5 menit
   - Seluruh kalkulasi jadwal, H/I/S/A, persen, rata-rata jam masuk,
     & ekspor file Excel (.csv) dijalankan 100% di browser.
   ============================================================ */

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import {
  getAcademicCalendar,
  getJakartaToday,
  getSchedule,
  getTeacherMonthlyAttendance,
} from '../../services/api';

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const SHORT_DAY_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const STATUS_STYLE = {
  H: { label: 'H', title: 'Hadir', color: '#047857', bg: '#ECFDF5' },
  I: { label: 'I', title: 'Izin', color: '#1D4ED8', bg: '#EFF6FF' },
  S: { label: 'S', title: 'Sakit', color: '#B45309', bg: '#FFFBEB' },
  A: { label: 'A', title: 'Alpha', color: '#B91C1C', bg: '#FEF2F2' },
  BELUM: { label: 'Belum', title: 'Hari ini belum absen', color: '#64748B', bg: '#F8FAFC' },
  LIBUR: { label: 'Libur', title: 'Hari Libur', color: '#94A3B8', bg: '#F8FAFC' },
  NONE: { label: '-', title: 'Tidak ada jadwal', color: '#94A3B8', bg: 'transparent' },
};

function parseTimeToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const clean = hhmm.trim().replace('.', ':');
  const match = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatMinutesToHHMM(totalMinutes) {
  if (!Number.isFinite(totalMinutes)) return '--:--';
  const rounded = Math.round(totalMinutes);
  const h = Math.floor(rounded / 60) % 24;
  const m = rounded % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function normalizeRecordCode(rec) {
  if (!rec) return null;
  const raw = String(rec.status || '').trim().toLowerCase();
  if (raw.includes('alpha') || raw.includes('alpa')) return 'A';
  if (raw.includes('izin') || raw.includes('ijin')) return 'I';
  if (raw.includes('sakit')) return 'S';
  if (raw === 'hadir' || raw.includes('hadir') || raw.includes('tugas') || raw.includes('dinas') || rec.timeIn || rec.jamMasuk) {
    return 'H';
  }
  return 'H';
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES_ID[(m || 1) - 1] || ''} ${y}`;
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export default function TeacherMonthlyRecapTable({ todayRecord = null }) {
  const { user, hasCapability } = useAuth();
  const today = getJakartaToday();
  const currentMonth = today.slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [viewMode, setViewMode] = useState('active'); // 'active' (hari jadwal & hadir) | 'all' (1..31)

  const canTeach = hasCapability('canTeachSubjects');
  const isCurrentOrFutureMonth = selectedMonth >= currentMonth;

  // 1 tiny indexed monthly query per teacher (cached 5 mins to keep server ultra-light)
  const { data: monthlyRecords = [], isLoading } = useQuery({
    queryKey: ['teacher-monthly-attendance', selectedMonth, user?.teacherId || user?.name],
    queryFn: () => getTeacherMonthlyAttendance(selectedMonth, user?.name, user?.teacherId),
    enabled: Boolean(user?.name),
    staleTime: 5 * 60 * 1000,
  });

  // Reuse cached weekly schedule (10 min cache) to detect teacher's scheduled weekdays
  const { data: allSchedules = [] } = useQuery({
    queryKey: ['mobile-schedule-all'],
    queryFn: () => getSchedule(),
    enabled: Boolean(user?.name),
    staleTime: 10 * 60 * 1000,
  });

  // Reuse cached academic calendar (10 min cache) to exclude official holidays
  const { data: calendarEvents = [] } = useQuery({
    queryKey: ['academic-calendar'],
    queryFn: getAcademicCalendar,
    staleTime: 10 * 60 * 1000,
  });

  // Determine which weekdays this teacher has teaching schedules
  const { scheduledDaysMap, hasAnySchedule, schoolHasSaturday } = useMemo(() => {
    const dayCounts = new Map();
    let anySat = false;
    const normalizedName = String(user?.name || '').trim().toLowerCase();

    for (const s of allSchedules) {
      if (s.day === 'Sabtu') anySat = true;
      const isMine =
        (user?.teacherId && s.teacherId && String(s.teacherId) === String(user.teacherId)) ||
        (normalizedName && String(s.teacher || '').trim().toLowerCase() === normalizedName);
      if (isMine && s.day) {
        dayCounts.set(s.day, (dayCounts.get(s.day) || 0) + 1);
      }
    }

    return {
      scheduledDaysMap: dayCounts,
      hasAnySchedule: dayCounts.size > 0,
      schoolHasSaturday: anySat,
    };
  }, [allSchedules, user?.teacherId, user?.name]);

  // Holiday date lookup map (YYYY-MM-DD -> holiday title)
  const holidayMap = useMemo(() => {
    const map = new Map();
    for (const ev of calendarEvents) {
      const type = String(ev.type || ev.jenis || '').toLowerCase();
      const dateStr = String(ev.date || ev.tanggal || '').slice(0, 10);
      if (dateStr && (type.includes('libur') || type === 'holiday')) {
        map.set(dateStr, ev.title || ev.judul || 'Libur');
      }
    }
    return map;
  }, [calendarEvents]);

  // Merge server monthly records + live optimistic todayRecord (zero extra fetch on check-in!)
  const recordsByDate = useMemo(() => {
    const map = new Map();
    for (const rec of monthlyRecords) {
      const d = String(rec.date || rec.tanggal || '').slice(0, 10);
      if (d) map.set(d, rec);
    }
    if (todayRecord && selectedMonth === currentMonth) {
      const td = String(todayRecord.date || todayRecord.tanggal || today).slice(0, 10);
      if (td.startsWith(`${selectedMonth}-`)) {
        map.set(td, todayRecord);
      }
    }
    return map;
  }, [monthlyRecords, todayRecord, selectedMonth, currentMonth, today]);

  // Build Excel-style daily rows & H / I / S / A + percentage summary purely on client
  const { rows, summary } = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const isStaffOrFullWorkday = !hasAnySchedule && (!canTeach || user?.role === 'staff' || user?.role === 'kepsek');

    let countH = 0;
    let countI = 0;
    let countS = 0;
    let countA = 0;
    let timeInSum = 0;
    let timeInCount = 0;

    const builtRows = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const utcDate = new Date(Date.UTC(year, month - 1, day));
      const dow = utcDate.getUTCDay(); // 0=Minggu .. 6=Sabtu
      const dayName = DAY_NAMES_ID[dow];
      const shortDay = SHORT_DAY_ID[dow];

      const isSunday = dow === 0;
      const holidayTitle = holidayMap.get(dateStr) || null;
      const isHoliday = isSunday || Boolean(holidayTitle);
      const isFuture = dateStr > today;
      const isToday = dateStr === today;

      const classCount = scheduledDaysMap.get(dayName) || 0;
      const hasScheduleOnDay = hasAnySchedule
        ? classCount > 0
        : isStaffOrFullWorkday && !isSunday && (dow <= 5 || schoolHasSaturday);

      const rec = recordsByDate.get(dateStr) || null;
      const timeIn = rec?.timeIn || rec?.jamMasuk || null;
      const timeOut = rec?.timeOut || rec?.jamPulang || null;

      let code = 'NONE';
      if (rec) {
        code = normalizeRecordCode(rec);
        if (code === 'H') countH += 1;
        else if (code === 'I') countI += 1;
        else if (code === 'S') countS += 1;
        else if (code === 'A') countA += 1;

        const mins = parseTimeToMinutes(timeIn);
        if (mins !== null) {
          timeInSum += mins;
          timeInCount += 1;
        }
      } else if (isHoliday) {
        code = 'LIBUR';
      } else if (isFuture) {
        code = 'NONE';
      } else if (isToday) {
        code = hasScheduleOnDay ? 'BELUM' : 'NONE';
      } else if (hasScheduleOnDay) {
        // Past scheduled day with no check-in and no Izin/Sakit -> Alpha
        code = 'A';
        countA += 1;
      }

      builtRows.push({
        dateStr,
        dayNum: String(day).padStart(2, '0'),
        dayName,
        shortDay,
        isToday,
        isHoliday,
        holidayTitle,
        isFuture,
        hasScheduleOnDay,
        classCount,
        timeIn,
        timeOut,
        code,
      });
    }

    const totalEffective = countH + countI + countS + countA;
    const percentage = totalEffective > 0 ? Math.round((countH / totalEffective) * 100) : 0;
    const avgTimeIn = timeInCount > 0 ? formatMinutesToHHMM(timeInSum / timeInCount) : '--:--';

    return {
      rows: builtRows,
      summary: {
        H: countH,
        I: countI,
        S: countS,
        A: countA,
        totalEffective,
        percentage,
        avgTimeIn,
      },
    };
  }, [
    selectedMonth,
    today,
    holidayMap,
    scheduledDaysMap,
    hasAnySchedule,
    canTeach,
    user?.role,
    schoolHasSaturday,
    recordsByDate,
  ]);

  const displayedRows = useMemo(() => {
    if (viewMode === 'all') return rows;
    return rows.filter(
      (r) => !r.isFuture && (r.code === 'H' || r.code === 'I' || r.code === 'S' || r.code === 'A' || r.code === 'BELUM')
    );
  }, [rows, viewMode]);

  const handleExportCsv = () => {
    const header = ['Tanggal', 'Hari', 'Jadwal', 'Jam Masuk', 'Jam Pulang', 'Status (H/I/S/A)'];
    const dataLines = rows
      .filter((r) => !r.isFuture)
      .map((r) => [
        r.dateStr,
        r.dayName,
        r.classCount > 0 ? `${r.classCount} jam` : r.hasScheduleOnDay ? 'Hari Kerja' : 'Tidak Ada',
        r.timeIn || '-',
        r.timeOut || '-',
        STATUS_STYLE[r.code]?.label || '-',
      ]);

    const footer = [
      [],
      ['REKAP BULANAN', formatMonthLabel(selectedMonth), `Guru: ${user?.name || '-'}`, '', '', ''],
      ['Hadir (H)', summary.H, 'Izin (I)', summary.I, 'Sakit (S)', summary.S],
      ['Alpha (A)', summary.A, 'Rata-rata Masuk', summary.avgTimeIn, 'Persentase Hadir', `${summary.percentage}%`],
    ];

    const csvString =
      '\uFEFF' +
      [header, ...dataLines, ...footer]
        .map((line) => line.map(escapeCsvCell).join(','))
        .join('\n');

    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = String(user?.name || 'guru').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `rekap-absen-${safeName}-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const percentColor =
    summary.totalEffective === 0
      ? '#64748B'
      : summary.percentage >= 90
        ? '#047857'
        : summary.percentage >= 75
          ? '#1D4ED8'
          : '#B91C1C';

  const cellBorder = '1px solid #CBD5E1';

  return (
    <section
      className="sia-client-surface"
      style={{
        padding: '18px 16px 20px',
        borderRadius: '16px',
        borderColor: '#DCE3EC',
      }}
    >
      {/* Top Bar: Title + Month Switcher + Export Excel */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#0F254A' }}>
            Rekap Kehadiran Bulanan
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
            Performa hadir berdasarkan jadwal & presensi GPS (H / I / S / A)
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {/* Month Switcher */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              border: '1px solid #CBD5E1',
              borderRadius: '9px',
              background: '#FFFFFF',
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              aria-label="Bulan sebelumnya"
              style={{
                width: '32px',
                height: '34px',
                border: 'none',
                background: 'transparent',
                color: '#334155',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <span
              style={{
                padding: '0 8px',
                fontSize: '12.5px',
                fontWeight: 700,
                color: '#0F254A',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              disabled={isCurrentOrFutureMonth}
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              aria-label="Bulan berikutnya"
              style={{
                width: '32px',
                height: '34px',
                border: 'none',
                background: 'transparent',
                color: isCurrentOrFutureMonth ? '#CBD5E1' : '#334155',
                cursor: isCurrentOrFutureMonth ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            style={{
              height: '36px',
              padding: '0 11px',
              borderRadius: '9px',
              border: '1px solid #CBD5E1',
              background: '#F8FAFC',
              color: '#0F254A',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Performance KPI + H / I / S / A Summary Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        {/* Persentase Kehadiran & Rata-rata Masuk */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '11px',
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#64748B' }}>
              Persentase Kehadiran
            </div>
            <div
              style={{
                fontSize: '26px',
                fontWeight: 800,
                color: percentColor,
                lineHeight: 1.15,
                marginTop: '2px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {summary.totalEffective > 0 ? `${summary.percentage}%` : '-'}
            </div>
          </div>

          <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ fontSize: '11px', color: '#64748B' }}>Rata-rata Masuk</div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '14.5px',
                fontWeight: 700,
                color: '#0F254A',
                marginTop: '2px',
              }}
            >
              {summary.avgTimeIn !== '--:--' ? `${summary.avgTimeIn} WIB` : '--:--'}
            </div>
          </div>
        </div>

        {/* 4 Excel Summary Cells: H | I | S | A */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            border: '1px solid #CBD5E1',
            borderRadius: '11px',
            overflow: 'hidden',
            background: '#FFFFFF',
          }}
        >
          {[
            { key: 'H', label: 'Hadir', value: summary.H, color: '#047857', bg: '#ECFDF5' },
            { key: 'I', label: 'Izin', value: summary.I, color: '#1D4ED8', bg: '#EFF6FF' },
            { key: 'S', label: 'Sakit', value: summary.S, color: '#B45309', bg: '#FFFBEB' },
            { key: 'A', label: 'Alpha', value: summary.A, color: '#B91C1C', bg: '#FEF2F2' },
          ].map((box, idx) => (
            <div
              key={box.key}
              style={{
                padding: '10px 6px',
                textAlign: 'center',
                background: box.bg,
                borderRight: idx < 3 ? '1px solid #CBD5E1' : 'none',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: box.color }}>
                {box.key}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', lineHeight: 1.2, marginTop: '2px' }}>
                {box.value}
              </div>
              <div style={{ fontSize: '10px', color: '#64748B' }}>{box.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* View Mode Filter Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '10px',
        }}
      >
        <div style={{ display: 'inline-flex', gap: '6px' }}>
          {[
            { key: 'active', label: 'Hari Jadwal & Hadir' },
            { key: 'all', label: 'Semua Tanggal' },
          ].map((opt) => {
            const active = viewMode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setViewMode(opt.key)}
                style={{
                  minHeight: '32px',
                  padding: '0 10px',
                  borderRadius: '7px',
                  border: active ? '1.5px solid #1D4ED8' : '1px solid #CBD5E1',
                  background: active ? '#EFF6FF' : '#FFFFFF',
                  color: active ? '#1D4ED8' : '#475569',
                  fontSize: '11.5px',
                  fontWeight: active ? 700 : 600,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: '11.5px', color: '#64748B', fontVariantNumeric: 'tabular-nums' }}>
          {displayedRows.length} baris ditampilkan
        </span>
      </div>

      {/* Excel-Style Spreadsheet Table */}
      <div
        style={{
          width: '100%',
          overflowX: 'auto',
          border: '1px solid #CBD5E1',
          borderRadius: '10px',
          background: '#FFFFFF',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {isLoading ? (
          <div style={{ padding: '24px', textAlign: 'center', fontSize: '13px', color: '#64748B' }}>
            Memuat rekap bulan {formatMonthLabel(selectedMonth)}...
          </div>
        ) : displayedRows.length === 0 ? (
          <div style={{ padding: '24px', textAlign: 'center', fontSize: '13px', color: '#64748B' }}>
            Belum ada catatan presensi atau hari jadwal berjalan di bulan {formatMonthLabel(selectedMonth)}.
          </div>
        ) : (
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '12.5px',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <thead>
              <tr style={{ background: '#F1F5F9', color: '#0F254A' }}>
                <th style={{ padding: '9px 8px', borderBottom: cellBorder, borderRight: cellBorder, textAlign: 'center', fontWeight: 700, width: '44px' }}>
                  Tgl
                </th>
                <th style={{ padding: '9px 8px', borderBottom: cellBorder, borderRight: cellBorder, textAlign: 'left', fontWeight: 700 }}>
                  Hari
                </th>
                <th style={{ padding: '9px 8px', borderBottom: cellBorder, borderRight: cellBorder, textAlign: 'center', fontWeight: 700 }}>
                  Jadwal
                </th>
                <th style={{ padding: '9px 8px', borderBottom: cellBorder, borderRight: cellBorder, textAlign: 'center', fontWeight: 700 }}>
                  Masuk
                </th>
                <th style={{ padding: '9px 8px', borderBottom: cellBorder, borderRight: cellBorder, textAlign: 'center', fontWeight: 700 }}>
                  Pulang
                </th>
                <th style={{ padding: '9px 8px', borderBottom: cellBorder, textAlign: 'center', fontWeight: 700, width: '58px' }}>
                  Ket
                </th>
              </tr>
            </thead>
            <tbody>
              {displayedRows.map((row, idx) => {
                const st = STATUS_STYLE[row.code] || STATUS_STYLE.NONE;
                const rowBg = row.isToday
                  ? '#EFF6FF'
                  : idx % 2 === 1
                    ? '#FAFCFF'
                    : '#FFFFFF';

                return (
                  <tr key={row.dateStr} style={{ background: rowBg }}>
                    <td
                      style={{
                        padding: '8px 6px',
                        borderBottom: cellBorder,
                        borderRight: cellBorder,
                        textAlign: 'center',
                        fontWeight: row.isToday ? 800 : 600,
                        color: row.isToday ? '#1D4ED8' : '#0F172A',
                      }}
                    >
                      {row.dayNum}
                    </td>
                    <td
                      style={{
                        padding: '8px 8px',
                        borderBottom: cellBorder,
                        borderRight: cellBorder,
                        color: row.isHoliday ? '#94A3B8' : '#334155',
                        fontWeight: row.isToday ? 700 : 500,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {row.shortDay}
                      {row.isToday && (
                        <span style={{ fontSize: '10px', color: '#1D4ED8', fontWeight: 700, marginLeft: '4px' }}>
                          (Hari ini)
                        </span>
                      )}
                    </td>
                    <td
                      style={{
                        padding: '8px 6px',
                        borderBottom: cellBorder,
                        borderRight: cellBorder,
                        textAlign: 'center',
                        color: row.hasScheduleOnDay ? '#0F254A' : '#94A3B8',
                        fontSize: '11.5px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {row.classCount > 0
                        ? `${row.classCount} jam`
                        : row.hasScheduleOnDay
                          ? 'Kerja'
                          : '-'}
                    </td>
                    <td
                      style={{
                        padding: '8px 6px',
                        borderBottom: cellBorder,
                        borderRight: cellBorder,
                        textAlign: 'center',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: row.timeIn ? 600 : 400,
                        color: row.timeIn ? '#0F172A' : '#94A3B8',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {row.timeIn || '--:--'}
                    </td>
                    <td
                      style={{
                        padding: '8px 6px',
                        borderBottom: cellBorder,
                        borderRight: cellBorder,
                        textAlign: 'center',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: row.timeOut ? 600 : 400,
                        color: row.timeOut ? '#0F172A' : '#94A3B8',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {row.timeOut || '--:--'}
                    </td>
                    <td
                      title={st.title}
                      style={{
                        padding: '7px 6px',
                        borderBottom: cellBorder,
                        textAlign: 'center',
                        fontWeight: 800,
                        color: st.color,
                        background: st.bg,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {st.label}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ background: '#F1F5F9', fontWeight: 700, color: '#0F254A' }}>
                <td
                  colSpan={2}
                  style={{ padding: '9px 8px', borderRight: cellBorder, textAlign: 'left', fontSize: '12px' }}
                >
                  TOTAL
                </td>
                <td
                  colSpan={3}
                  style={{
                    padding: '9px 8px',
                    borderRight: cellBorder,
                    textAlign: 'center',
                    fontSize: '11.5px',
                    color: '#334155',
                  }}
                >
                  H: {summary.H} · I: {summary.I} · S: {summary.S} · A: {summary.A}
                </td>
                <td
                  style={{
                    padding: '9px 6px',
                    textAlign: 'center',
                    fontWeight: 800,
                    color: percentColor,
                  }}
                >
                  {summary.totalEffective > 0 ? `${summary.percentage}%` : '-'}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* Compact Legend */}
      <div style={{ marginTop: '10px', fontSize: '11px', color: '#64748B', lineHeight: 1.5 }}>
        <strong>Keterangan:</strong> <strong>H</strong> = Hadir (termasuk hadir saat tidak ada jam mengajar), <strong>I</strong> = Izin, <strong>S</strong> = Sakit, <strong>A</strong> = Alpha (ada jadwal tapi tidak absen). Hari Minggu & tanggal libur tidak dihitung Alpha.
      </div>
    </section>
  );
}
