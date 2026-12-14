/* ============================================================
   MobileAbsenGPSPage.jsx — Presensi Lokasi Guru (Web Client)
   Anti-slop institutional UI: zero emojis, zero pill capsules,
   tabular JetBrains Mono readouts, >= 48px primary touch CTAs.
   ============================================================ */

import { useState, useEffect } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useSettings } from '../../hooks/useSettings';
import {
  submitTeacherAttendance,
  getTeacherAttendance,
  getCachedAttendance,
  setCachedAttendance,
  removeCachedAttendance,
  getJakartaToday,
} from '../../services/api';
import { SCHOOL_GEOFENCE } from '../../config/constants';
import { evaluateClientGeofence, requestCurrentPosition } from '../../utils/geolocation';

function getStatusDisplay(status, hasCheckedIn) {
  if (!hasCheckedIn) {
    return { label: 'Belum Absen', color: '#B45309' };
  }
  const s = (status || '').toLowerCase();
  if (s === 'hadir' || s.includes('hadir') || s.includes('tepat')) {
    return { label: 'Hadir', color: '#047857' };
  }
  if (s.includes('izin') || s.includes('ijin')) {
    return { label: 'Izin', color: '#1D4ED8' };
  }
  if (s.includes('sakit')) {
    return { label: 'Sakit', color: '#B45309' };
  }
  if (s.includes('tugas_luar')) {
    return { label: 'Tugas Luar', color: '#1D4ED8' };
  }
  if (s.includes('alpha') || s.includes('alpa')) {
    return { label: 'Alpha', color: '#B91C1C' };
  }
  return { label: status || 'Hadir', color: '#047857' };
}

export default function MobileAbsenGPSPage() {
  const { user } = useAuth();
  const { settings, syncGeofenceFromServer } = useSettings();
  const schoolGeofence = settings?.geofence || SCHOOL_GEOFENCE;

  const today = getJakartaToday();

  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);
  const [todayRecord, setTodayRecord] = useState(() => getCachedAttendance(user?.name, today));
  const [permissionStatus, setPermissionStatus] = useState('unknown');

  const hasCheckedIn = Boolean(todayRecord?.timeIn);
  const statusDisplay = getStatusDisplay(todayRecord?.status, hasCheckedIn);

  /* Cek status permission GPS saat halaman dimuat & auto-deteksi jika izin sudah aktif */
  useEffect(() => {
    let active = true;
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((result) => {
        if (!active) return;
        setPermissionStatus(result.state);
        result.onchange = () => setPermissionStatus(result.state);
        if (result.state === 'granted') {
          setLocating(true);
          requestCurrentPosition().then((posRes) => {
            if (!active) return;
            setLocating(false);
            if (posRes.ok && posRes.coords) {
              setCoords(posRes.coords);
            }
          });
        }
      }).catch(() => {
        if (active) setPermissionStatus('unknown');
      });
    }
    return () => { active = false; };
  }, []);

  /* Sinkronisasi data presensi secara background & realtime */
  useEffect(() => {
    if (!user?.name) return;

    const cached = getCachedAttendance(user.name, today);
    if (cached) setTodayRecord(cached);

    const syncFromServer = () => {
      getTeacherAttendance(today, user.name, user.teacherId).then((data) => {
        if (!Array.isArray(data)) return;
        const normalizedUserName = String(user.name || '').trim().toLowerCase();
        const rec =
          data.find((r) =>
            ((user.teacherId && r.teacherId === user.teacherId) ||
              String(r.teacherName || r.guruName || '').trim().toLowerCase() === normalizedUserName) &&
            (r.date === today || r.tanggal === today)
          ) ||
          (user.teacherId && data.length === 1 && (data[0].date === today || data[0].tanggal === today) ? data[0] : null);
        if (rec) {
          setTodayRecord(rec);
          setCachedAttendance(user.name, today, rec);
        } else {
          setTodayRecord(null);
          removeCachedAttendance(user.name, today);
        }
      }).catch((err) => {
        console.warn('Background attendance fetch error:', err);
      });
    };

    syncFromServer();

    const handleUpdate = (e) => {
      if (e.detail?.teacherName === user.name && e.detail?.date === today) {
        setTodayRecord(e.detail.record);
      }
    };
    const handleRealtime = (e) => {
      const type = e?.detail?.type;
      if (type === 'teacher-attendance:updated' || type === 'sync:resumed') {
        syncFromServer();
      }
    };
    window.addEventListener('sia-attendance-updated', handleUpdate);
    window.addEventListener('sia-realtime-update', handleRealtime);
    return () => {
      window.removeEventListener('sia-attendance-updated', handleUpdate);
      window.removeEventListener('sia-realtime-update', handleRealtime);
    };
  }, [user?.name, user?.teacherId, today]);

  const proximity = evaluateClientGeofence(coords, schoolGeofence);
  const distance = proximity.distanceMeters;
  const isWithin = proximity.isWithin;

  const getLocation = async () => {
    setLocating(true);
    setMessage(null);

    const result = await requestCurrentPosition();
    setLocating(false);

    if (result.ok && result.coords) {
      setCoords(result.coords);
      setPermissionStatus('granted');
      const nextProx = evaluateClientGeofence(result.coords, schoolGeofence);
      setMessage({
        type: nextProx.isWithin ? 'success' : 'error',
        text: nextProx.isWithin
          ? `Lokasi terverifikasi di dalam area sekolah (jarak ${nextProx.distanceMeters} m, akurasi ±${result.coords.accuracy} m).`
          : `Lokasi terdeteksi ${nextProx.distanceMeters} m dari sekolah (batas radius ${schoolGeofence.radiusMeters} m, akurasi ±${result.coords.accuracy} m).`,
      });
    } else {
      if (result.code === 'PERMISSION_DENIED') {
        setPermissionStatus('denied');
      }
      setMessage({ type: 'error', text: result.message });
    }
  };

  const handleAbsen = async (type) => {
    if (!coords) {
      setMessage({ type: 'error', text: 'Lokasi belum dideteksi. Tekan "Deteksi Lokasi" terlebih dahulu.' });
      return;
    }

    if (!isWithin) {
      setMessage({ type: 'error', text: `Anda berada di luar area sekolah (${distance} m). Batas radius maksimal ${schoolGeofence.radiusMeters} m.` });
      return;
    }

    const now = new Date();
    const currentTime = now.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).replace('.', ':');

    const previousRecord = todayRecord;

    const optimisticRecord = {
      ...(previousRecord || {}),
      teacherName: user?.name,
      guruName: user?.name,
      date: today,
      tanggal: today,
      status: 'hadir',
      timeIn: type === 'in' ? currentTime : (previousRecord?.timeIn || currentTime),
      jamMasuk: type === 'in' ? currentTime : (previousRecord?.jamMasuk || currentTime),
      timeOut: type === 'out' ? currentTime : (previousRecord?.timeOut || null),
      jamPulang: type === 'out' ? currentTime : (previousRecord?.jamPulang || null),
      distanceMeters: distance,
      jarakMeter: distance,
      isWithinGeofence: isWithin,
    };

    setTodayRecord(optimisticRecord);
    setCachedAttendance(user?.name, today, optimisticRecord);
    setSubmitting(true);
    setMessage({ type: 'info', text: `Menyimpan presensi ${type === 'in' ? 'masuk' : 'pulang'}...` });

    const rollbackOptimistic = () => {
      setTodayRecord(previousRecord || null);
      if (previousRecord) {
        setCachedAttendance(user?.name, today, previousRecord);
      } else {
        removeCachedAttendance(user?.name, today);
      }
    };

    try {
      const res = await submitTeacherAttendance({
        teacherName: user?.name,
        teacherId: user?.teacherId || undefined,
        type,
        coords,
      });

      if (res.success) {
        setMessage({ type: 'success', text: res.message || 'Presensi berhasil disimpan.' });
        if (res.record) {
          setTodayRecord(res.record);
          setCachedAttendance(user?.name, today, res.record);
          if (res.record.teacherId && res.record.teacherId !== user?.teacherId) {
            window.dispatchEvent(new CustomEvent('sia-user-roles-updated'));
          }
        }
        setCoords(null);
      } else {
        if (res.geofence) {
          syncGeofenceFromServer(res.geofence);
        }
        if (res.record) {
          setTodayRecord(res.record);
          setCachedAttendance(user?.name, today, res.record);
        } else {
          rollbackOptimistic();
        }
        setMessage({ type: 'error', text: res.error || 'Gagal menyimpan presensi.' });
      }
    } catch (err) {
      console.warn('Submit attendance error:', err);
      rollbackOptimistic();
      setMessage({
        type: 'error',
        text: 'Gagal terhubung ke server. Presensi belum tersimpan — periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const canCheckIn = Boolean(coords && !submitting && !todayRecord?.timeIn && isWithin);
  const canCheckOut = Boolean(coords && !submitting && todayRecord?.timeIn && !todayRecord?.timeOut && isWithin);

  return (
    <div style={{ padding: '20px 16px 28px' }}>
      <div style={{ marginBottom: '18px' }}>
        <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.02em', margin: '0 0 3px' }}>
          Absen GPS
        </h1>
        <p style={{ fontSize: '13px', color: '#64748B', margin: 0, fontVariantNumeric: 'tabular-nums' }}>
          Presensi berbasis geolokasi sekolah · Radius {schoolGeofence.radiusMeters} m
        </p>
      </div>

      {/* Permission Warning */}
      {permissionStatus === 'denied' && (
        <div
          role="alert"
          style={{
            padding: '14px 16px',
            borderRadius: '12px',
            marginBottom: '16px',
            background: '#FEF2F2',
            border: '1px solid #FECACA',
          }}
        >
          <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#B91C1C', marginBottom: '4px' }}>
            Izin lokasi diblokir browser
          </div>
          <p style={{ fontSize: '12.5px', color: '#7F1D1D', margin: 0, lineHeight: 1.5 }}>
            Aktifkan izin lokasi untuk situs ini di pengaturan browser Anda lalu muat ulang halaman.
          </p>
        </div>
      )}

      <div className="sia-client-gps-grid">
        {/* Left/Top: Geofence Verification & Action Controls */}
        <section className="sia-client-surface" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '16px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: coords ? (isWithin ? '#ECFDF5' : '#FFFBEB') : '#F1F5F9',
                color: coords ? (isWithin ? '#047857' : '#B45309') : '#475569',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              {coords && isWithin ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              )}
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  color: coords ? (isWithin ? '#047857' : '#B45309') : '#0F172A',
                  lineHeight: 1.3,
                }}
              >
                {locating
                  ? 'Mengunci sinyal GPS...'
                  : coords
                    ? (isWithin ? 'Berada di Dalam Area Sekolah' : 'Di Luar Area Sekolah')
                    : 'Lokasi Belum Terdeteksi'}
              </div>
              <p style={{ fontSize: '12.5px', color: '#64748B', margin: '3px 0 0', lineHeight: 1.45, fontVariantNumeric: 'tabular-nums' }}>
                {coords
                  ? `Jarak ${distance} m dari titik sekolah · Akurasi ±${coords.accuracy} m`
                  : 'Ketuk tombol Deteksi Lokasi untuk memverifikasi posisi Anda.'}
              </p>
              {coords && (
                <p
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '11.5px',
                    color: '#64748B',
                    margin: '4px 0 0',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}
                </p>
              )}
            </div>
          </div>

          {message && (
            <div
              role="status"
              style={{
                padding: '11px 14px',
                borderRadius: '10px',
                marginBottom: '14px',
                background:
                  message.type === 'success'
                    ? '#ECFDF5'
                    : message.type === 'info'
                      ? '#EFF6FF'
                      : '#FEF2F2',
                border: `1px solid ${
                  message.type === 'success'
                    ? '#A7F3D0'
                    : message.type === 'info'
                      ? '#BFDBFE'
                      : '#FECACA'
                }`,
                fontSize: '13px',
                color:
                  message.type === 'success'
                    ? '#065F46'
                    : message.type === 'info'
                      ? '#1E40AF'
                      : '#991B1B',
                lineHeight: 1.5,
              }}
            >
              {message.text}
            </div>
          )}

          {/* Location Trigger */}
          <button
            type="button"
            onClick={getLocation}
            disabled={locating}
            style={{
              width: '100%',
              minHeight: '48px',
              padding: '0 16px',
              borderRadius: '10px',
              marginBottom: '10px',
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              color: locating ? '#64748B' : '#0F172A',
              fontSize: '14px',
              fontWeight: 600,
              cursor: locating ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              transition: 'border-color 150ms ease, background-color 150ms ease',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
            <span>{locating ? 'Mendeteksi Lokasi...' : coords ? 'Perbarui Lokasi GPS' : 'Deteksi Lokasi'}</span>
          </button>

          {/* Primary Check-In & Check-Out Actions */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <button
              type="button"
              onClick={() => handleAbsen('in')}
              disabled={!canCheckIn}
              style={{
                minHeight: '48px',
                padding: '0 14px',
                borderRadius: '10px',
                border: 'none',
                background: canCheckIn ? '#1D4ED8' : '#E2E8F0',
                color: canCheckIn ? '#FFFFFF' : '#64748B',
                fontSize: '14px',
                fontWeight: 600,
                cursor: canCheckIn ? 'pointer' : 'not-allowed',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
                transition: 'opacity 150ms ease',
              }}
            >
              {todayRecord?.timeIn
                ? `Masuk ${todayRecord.timeIn}`
                : submitting
                  ? 'Menyimpan...'
                  : 'Absen Masuk'}
            </button>

            <button
              type="button"
              onClick={() => handleAbsen('out')}
              disabled={!canCheckOut}
              style={{
                minHeight: '48px',
                padding: '0 14px',
                borderRadius: '10px',
                border: canCheckOut ? 'none' : '1px solid #E2E8F0',
                background: canCheckOut ? '#0F172A' : '#F8FAFC',
                color: canCheckOut ? '#FFFFFF' : '#64748B',
                fontSize: '14px',
                fontWeight: 600,
                cursor: canCheckOut ? 'pointer' : 'not-allowed',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
                transition: 'opacity 150ms ease',
              }}
            >
              {todayRecord?.timeOut
                ? `Pulang ${todayRecord.timeOut}`
                : submitting && todayRecord?.timeIn
                  ? 'Menyimpan...'
                  : 'Absen Pulang'}
            </button>
          </div>
        </section>

        {/* Right/Bottom: Today's Attendance Record */}
        <section className="sia-client-surface" style={{ padding: '20px' }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '14px' }}>
            Ringkasan Presensi Hari Ini
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingBottom: '12px',
              marginBottom: '12px',
              borderBottom: '1px solid #EEF1F5',
            }}
          >
            <span style={{ fontSize: '13px', color: '#64748B' }}>Status</span>
            <span style={{ fontSize: '14px', fontWeight: 700, color: statusDisplay.color }}>
              {statusDisplay.label}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingBottom: '12px',
              marginBottom: '12px',
              borderBottom: '1px solid #EEF1F5',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span style={{ fontSize: '13px', color: '#64748B' }}>Jam Masuk</span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '14px',
                fontWeight: 600,
                color: todayRecord?.timeIn ? '#0F172A' : '#94A3B8',
              }}
            >
              {todayRecord?.timeIn ? `${todayRecord.timeIn} WIB` : '--:--'}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span style={{ fontSize: '13px', color: '#64748B' }}>Jam Pulang</span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '14px',
                fontWeight: 600,
                color: todayRecord?.timeOut ? '#0F172A' : '#94A3B8',
              }}
            >
              {todayRecord?.timeOut ? `${todayRecord.timeOut} WIB` : '--:--'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
