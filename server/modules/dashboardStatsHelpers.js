/**
 * Shared Jakarta-timezone date context and deduplicated attendance aggregation
 * for Admin Dashboard stats (used by both Prisma production routes and mockStore).
 */

const JAKARTA_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export const ALLOWED_TEACHER_ATTENDANCE_STATUSES = new Set([
  'hadir',
  'izin',
  'sakit',
  'tugas_luar',
  'alpha',
]);

export function isValidIsoDateStr(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/**
 * Returns today's date string (YYYY-MM-DD), Indonesian weekday name,
 * and UTC midnight range boundaries derived strictly in Asia/Jakarta timezone.
 */
export function getJakartaDateContext(now = new Date()) {
  const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcCalendarDate = new Date(Date.UTC(year, month - 1, day));
  const dayName = JAKARTA_DAYS[utcCalendarDate.getUTCDay()] || 'Senin';
  const dayStartUtc = new Date(`${dateStr}T00:00:00.000Z`);
  const nextDayStartUtc = new Date(dayStartUtc.getTime() + 24 * 60 * 60 * 1000);

  return {
    dateStr,
    dayName,
    dayStartUtc,
    nextDayStartUtc,
  };
}

function normalizeStatus(value) {
  return String(value || '').trim().toLowerCase();
}

function extractRecordDateStr(record) {
  const raw = record?.tanggal ?? record?.date;
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString().split('T')[0];
  }
  const str = String(raw).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function normalizeTimeDisplay(value) {
  if (!value) return null;
  return String(value).trim().replace('.', ':');
}

function getRecencyScore(record) {
  const ts = record?.updatedAt || record?.createdAt;
  if (ts) {
    const parsed = new Date(ts).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

/**
 * Deduplicates teacher attendance records by guruId (preventing double counts)
 * and computes consistent counts, percentages, and recent check-ins.
 */
export function aggregateTeacherAttendanceToday(records = [], totalTeachers = 0, filterDateStr = null) {
  const deduped = new Map();

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (!rec) continue;
    if (filterDateStr) {
      const recDate = extractRecordDateStr(rec);
      if (recDate && recDate !== filterDateStr) continue;
    }

    const key = String(rec.guruId || rec.teacherId || rec.id || `row-${i}`);
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, rec);
      continue;
    }

    const existingScore = getRecencyScore(existing);
    const nextScore = getRecencyScore(rec);
    if (nextScore > existingScore || (nextScore === existingScore && rec.jamMasuk && !existing.jamMasuk)) {
      deduped.set(key, rec);
    }
  }

  let hadir = 0;
  let izin = 0;
  let sakit = 0;
  let tugasLuar = 0;
  let recordedAlpha = 0;

  const uniqueRecords = Array.from(deduped.values());
  for (const rec of uniqueRecords) {
    const status = normalizeStatus(rec.status);
    if (status === 'hadir') hadir += 1;
    else if (status === 'izin') izin += 1;
    else if (status === 'sakit') sakit += 1;
    else if (status === 'tugas_luar') tugasLuar += 1;
    else if (status === 'alpha') recordedAlpha += 1;
  }

  const accountedPresentOrExcused = hadir + izin + sakit + tugasLuar;
  const effectiveTotalTeachers = Math.max(Number(totalTeachers) || 0, accountedPresentOrExcused + recordedAlpha);
  const belumHadir = Math.max(0, effectiveTotalTeachers - accountedPresentOrExcused);
  const percentage =
    effectiveTotalTeachers > 0
      ? Math.min(100, Math.round((hadir / effectiveTotalTeachers) * 100))
      : 0;

  const recentCheckIns = uniqueRecords
    .filter((rec) => normalizeStatus(rec.status) !== 'alpha')
    .sort((a, b) => {
      const scoreDiff = getRecencyScore(b) - getRecencyScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return String(b.jamMasuk || b.timeIn || '').localeCompare(String(a.jamMasuk || a.timeIn || ''));
    })
    .slice(0, 6)
    .map((rec) => ({
      id: rec.id || `${rec.guruId || rec.teacherId}-${filterDateStr || 'today'}`,
      guruId: rec.guruId || rec.teacherId || null,
      name: rec.guru?.name || rec.guruName || rec.teacherName || 'Guru',
      status: normalizeStatus(rec.status) || 'hadir',
      jamMasuk: normalizeTimeDisplay(rec.jamMasuk || rec.timeIn),
      jamPulang: normalizeTimeDisplay(rec.jamPulang || rec.timeOut),
      sumber: normalizeStatus(rec.sumber || rec.source) || 'gps',
      jarakMeter: Number.isFinite(Number(rec.jarakMeter ?? rec.distanceMeters))
        ? Number(rec.jarakMeter ?? rec.distanceMeters)
        : null,
    }));

  return {
    summary: {
      hadir,
      izin,
      sakit,
      tugasLuar,
      alpha: belumHadir,
      belumHadir,
      totalRecorded: uniqueRecords.length,
      totalTeachers: effectiveTotalTeachers,
      percentage,
    },
    recentCheckIns,
  };
}

/**
 * Deduplicates daily student attendance records by siswaId and computes summary metrics.
 */
export function aggregateStudentAttendanceToday(records = [], filterDateStr = null) {
  const deduped = new Map();

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (!rec) continue;
    if (filterDateStr) {
      const recDate = extractRecordDateStr(rec);
      if (recDate && recDate !== filterDateStr) continue;
    }

    const key = String(rec.siswaId || rec.studentId || rec.id || `row-${i}`);
    const existing = deduped.get(key);
    if (!existing || getRecencyScore(rec) >= getRecencyScore(existing)) {
      deduped.set(key, rec);
    }
  }

  let hadir = 0;
  let izin = 0;
  let sakit = 0;
  let alpha = 0;
  let bolos = 0;

  const uniqueRecords = Array.from(deduped.values());
  for (const rec of uniqueRecords) {
    const pagi = normalizeStatus(rec.statusPagi);
    const sore = normalizeStatus(rec.statusSore);
    if (pagi === 'hadir') hadir += 1;
    else if (pagi === 'izin') izin += 1;
    else if (pagi === 'sakit') sakit += 1;
    else if (pagi === 'alpha') alpha += 1;

    if (pagi === 'hadir' && sore === 'alpha') bolos += 1;
  }

  const total = hadir + izin + sakit + alpha;
  const percentage = total > 0 ? Math.min(100, Math.round((hadir / total) * 100)) : 0;

  return {
    hadir,
    izin,
    sakit,
    alpha,
    bolos,
    totalRecorded: uniqueRecords.length,
    percentage,
  };
}
