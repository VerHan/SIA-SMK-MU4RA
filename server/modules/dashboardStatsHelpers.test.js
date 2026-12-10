import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getJakartaDateContext,
  aggregateTeacherAttendanceToday,
  aggregateStudentAttendanceToday,
  isValidIsoDateStr,
} from './dashboardStatsHelpers.js';

test('getJakartaDateContext derives weekday and date strictly in Asia/Jakarta timezone', () => {
  // 2026-12-09T20:30:00Z is already Thursday 2026-12-10 03:30 WIB
  const utcLateNight = new Date('2026-12-09T20:30:00.000Z');
  const ctx = getJakartaDateContext(utcLateNight);

  assert.equal(ctx.dateStr, '2026-12-10');
  assert.equal(ctx.dayName, 'Kamis');
  assert.equal(ctx.dayStartUtc.toISOString(), '2026-12-10T00:00:00.000Z');
  assert.equal(ctx.nextDayStartUtc.toISOString(), '2026-12-11T00:00:00.000Z');
});

test('aggregateTeacherAttendanceToday deduplicates per guruId, filters date, and tracks tugas_luar', () => {
  const records = [
    {
      id: 'a1',
      guruId: 'g1',
      tanggal: '2026-12-10',
      status: 'hadir',
      jamMasuk: '07:05',
      sumber: 'gps',
      jarakMeter: 18,
      guru: { name: 'Budi Santoso' },
      createdAt: '2026-12-10T00:05:00.000Z',
    },
    // Duplicate older row for g1 should not double-count
    {
      id: 'a1-old',
      guruId: 'g1',
      tanggal: '2026-12-10',
      status: 'hadir',
      jamMasuk: '07:01',
      sumber: 'gps',
      guru: { name: 'Budi Santoso' },
      createdAt: '2026-12-10T00:01:00.000Z',
    },
    // Yesterday's record should be excluded when filterDateStr is passed
    {
      id: 'a-yesterday',
      guruId: 'g2',
      tanggal: '2026-12-09',
      status: 'hadir',
      jamMasuk: '07:10',
      sumber: 'gps',
      guru: { name: 'Siti Aminah' },
    },
    // Tugas luar teacher today
    {
      id: 'a3',
      guruId: 'g3',
      tanggal: '2026-12-10T01:15:00.000Z',
      status: 'tugas_luar',
      sumber: 'manual',
      guru: { name: 'Ahmad Fauzi' },
      createdAt: '2026-12-10T01:15:00.000Z',
    },
  ];

  const { summary, recentCheckIns } = aggregateTeacherAttendanceToday(records, 10, '2026-12-10');

  assert.equal(summary.hadir, 1);
  assert.equal(summary.tugasLuar, 1);
  assert.equal(summary.izin, 0);
  assert.equal(summary.sakit, 0);
  assert.equal(summary.alpha, 8);
  assert.equal(summary.belumHadir, 8);
  assert.equal(summary.percentage, 10);
  assert.equal(recentCheckIns.length, 2);
  assert.equal(recentCheckIns[0].name, 'Ahmad Fauzi');
  assert.equal(recentCheckIns[1].name, 'Budi Santoso');
  assert.equal(recentCheckIns[1].jamMasuk, '07:05');
});

test('aggregateStudentAttendanceToday deduplicates by siswaId and computes bolos accurately', () => {
  const records = [
    { id: 's1', siswaId: 'st1', date: '2026-12-10', statusPagi: 'hadir', statusSore: 'hadir', createdAt: '2026-12-10T00:10:00Z' },
    { id: 's2', siswaId: 'st1', date: '2026-12-10', statusPagi: 'hadir', statusSore: 'alpha', createdAt: '2026-12-10T07:10:00Z' },
    { id: 's3', siswaId: 'st2', date: '2026-12-10', statusPagi: 'izin', statusSore: 'izin' },
    { id: 's4', siswaId: 'st3', date: '2026-12-09', statusPagi: 'hadir', statusSore: 'hadir' },
  ];

  const result = aggregateStudentAttendanceToday(records, '2026-12-10');
  assert.equal(result.hadir, 1);
  assert.equal(result.izin, 1);
  assert.equal(result.bolos, 1);
  assert.equal(result.totalRecorded, 2);
  assert.equal(result.percentage, 50);
});

test('isValidIsoDateStr rejects invalid calendar dates', () => {
  assert.equal(isValidIsoDateStr('2026-12-10'), true);
  assert.equal(isValidIsoDateStr('2026-02-30'), false);
  assert.equal(isValidIsoDateStr('10-12-2026'), false);
});
