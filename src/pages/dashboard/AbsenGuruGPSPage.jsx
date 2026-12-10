/* ============================================================
   AbsenGuruGPSPage — Absensi Guru Menggunakan Geofencing GPS
   ============================================================ */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { MapContainer, TileLayer, Circle, Marker, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useAuth } from '../../hooks/useAuth';
import { useSettings } from '../../hooks/useSettings';
import { SCHOOL_GEOFENCE } from '../../config/constants';
import { evaluateClientGeofence, requestCurrentPosition } from '../../utils/geolocation';
import { getJakartaToday, getTeacherAttendance, submitTeacherAttendance } from '../../services/api';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Table from '../../components/ui/Table';
import Toast from '../../components/ui/Toast';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

/* Fix leaflet icon issue */
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

function MapRecenter({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target && Number.isFinite(target[0]) && Number.isFinite(target[1])) {
      map.setView(target, map.getZoom());
    }
  }, [target?.[0], target?.[1], map]);
  return null;
}

export default function AbsenGuruGPSPage() {
  const { user } = useAuth();
  const { settings, syncGeofenceFromServer } = useSettings();
  const schoolGeofence = settings?.geofence || SCHOOL_GEOFENCE;
  const today = getJakartaToday();

  const [coords, setCoords] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [loadingGps, setLoadingGps] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState([]);
  const [toast, setToast] = useState(null);

  const proximity = evaluateClientGeofence(coords, schoolGeofence);
  const distance = proximity.distanceMeters;
  const isWithinGeofence = proximity.isWithin;

  const myTodayRecord = useMemo(() => {
    if (!user) return null;
    const normalizedName = String(user.name || '').trim().toLowerCase();
    return (
      history.find(
        (r) =>
          (user.teacherId && r.teacherId === user.teacherId) ||
          String(r.teacherName || r.guruName || '').trim().toLowerCase() === normalizedName
      ) || null
    );
  }, [history, user]);

  const hasCheckedIn = Boolean(myTodayRecord?.timeIn);
  const hasCheckedOut = Boolean(myTodayRecord?.timeOut);

  const loadHistory = useCallback(() => {
    getTeacherAttendance(today).then((rows) => {
      if (Array.isArray(rows)) setHistory(rows);
    });
  }, [today]);

  const fetchLocation = useCallback(async () => {
    setLoadingGps(true);
    setGpsError('');
    const result = await requestCurrentPosition();
    setLoadingGps(false);

    if (result.ok && result.coords) {
      setCoords(result.coords);
    } else {
      setCoords(null);
      setGpsError(result.message);
    }
  }, []);

  useEffect(() => {
    fetchLocation();
    loadHistory();

    const handleRealtime = (event) => {
      const type = event?.detail?.type;
      if (type === 'teacher-attendance:updated' || type === 'sync:resumed') {
        loadHistory();
      }
    };
    window.addEventListener('sia-realtime-update', handleRealtime);
    return () => window.removeEventListener('sia-realtime-update', handleRealtime);
  }, [fetchLocation, loadHistory]);

  const handleAttendance = async (type) => {
    if (!coords) {
      setToast({ type: 'error', message: 'Lokasi GPS belum terdeteksi. Klik "Refresh GPS" terlebih dahulu di area sekolah.' });
      return;
    }
    if (!isWithinGeofence) {
      setToast({ type: 'error', message: `Absen ditolak! Anda berada ${distance}m dari sekolah (Batas radius: ${schoolGeofence.radiusMeters}m).` });
      return;
    }

    setSubmitting(true);
    const res = await submitTeacherAttendance({
      teacherName: user?.name || 'Guru SMK',
      teacherId: user?.teacherId || undefined,
      type,
      coords: { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy },
    });
    setSubmitting(false);

    if (res.success) {
      setToast({ type: 'success', message: res.message });
      if (res.record?.teacherId && res.record.teacherId !== user?.teacherId) {
        window.dispatchEvent(new CustomEvent('sia-user-roles-updated'));
      }
      loadHistory();
    } else {
      if (res.geofence) {
        syncGeofenceFromServer(res.geofence);
      }
      if (res.record) {
        loadHistory();
      }
      setToast({ type: 'error', message: res.error || 'Gagal menyimpan presensi.' });
    }
  };

  const mapCenter = coords
    ? [coords.latitude, coords.longitude]
    : [schoolGeofence.latitude, schoolGeofence.longitude];

  const columns = [
    { header: 'Nama Guru', accessor: 'teacherName', cellStyle: { fontWeight: 'var(--font-weight-medium)' } },
    { header: 'Tanggal', accessor: 'date' },
    { header: 'Jam Masuk', render: (row) => (row.timeIn ? <Badge variant="success">{row.timeIn} WIB</Badge> : '—') },
    { header: 'Jam Pulang', render: (row) => (row.timeOut ? <Badge variant="info">{row.timeOut} WIB</Badge> : '—') },
    { header: 'Jarak GPS', render: (row) => <span>{row.distanceMeters != null ? `${row.distanceMeters} meter` : '—'}</span> },
    {
      header: 'Status Presensi',
      render: (row) => (
        <Badge variant={row.isWithinGeofence ? 'success' : 'danger'}>
          {row.status}
        </Badge>
      ),
    },
  ];

  return (
    <div>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div style={{ marginBottom: 'var(--space-6)' }}>
        <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 'var(--font-weight-extrabold)', marginBottom: 'var(--space-1)' }}>
          Presensi Guru (Geofencing GPS)
        </h1>
        <p style={{ color: 'var(--color-text-secondary)' }}>
          Pastikan Anda berada di dalam area lingkaran sekolah sebelum melakukan absen masuk atau pulang.
        </p>
      </div>

      <style>{`
        .gps-grid-container {
          display: grid;
          grid-template-columns: 1fr;
          gap: var(--space-6);
          margin-bottom: var(--space-8);
        }
        @media (min-width: 900px) {
          .gps-grid-container {
            grid-template-columns: 1fr 1fr;
          }
        }
      `}</style>

      <div className="gps-grid-container">
        {/* GPS Control Card */}
        <Card style={{
          background: isWithinGeofence
            ? 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 100%)'
            : 'linear-gradient(135deg, #FEF2F2 0%, #FEE2E2 100%)',
          border: isWithinGeofence ? '1.5px solid #3B82F6' : '1.5px solid #EF4444',
          display: 'flex',
          flexDirection: 'column',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
            <span style={{ fontWeight: 'var(--font-weight-bold)', fontSize: 'var(--font-size-sm)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Status Lokasi GPS Anda
            </span>
            <Button size="sm" variant="ghost" onClick={fetchLocation} loading={loadingGps}>
              Refresh GPS
            </Button>
          </div>

          {loadingGps ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <LoadingSpinner message="Mendeteksi koordinat GPS..." />
            </div>
          ) : (
            <>
              <div style={{ textAlign: 'center', margin: 'var(--space-3) 0', flex: 1 }}>
                <div style={{
                  fontSize: 'var(--font-size-3xl)',
                  fontWeight: 'var(--font-weight-extrabold)',
                  color: isWithinGeofence ? 'var(--color-primary)' : 'var(--color-danger)',
                }}>
                  {distance !== null ? `${distance} Meter` : 'Belum Terdeteksi'}
                </div>

                <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                  Jarak Anda dari Titik Sekolah (Radius: {schoolGeofence.radiusMeters}m)
                </div>

                {coords && (
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                    Koordinat: {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)} · Akurasi ±{coords.accuracy}m
                  </div>
                )}

                <div style={{ marginTop: 'var(--space-3)' }}>
                  <Badge variant={isWithinGeofence ? 'success' : 'danger'} size="md">
                    {isWithinGeofence ? 'Di Dalam Area Sekolah' : 'Di Luar Area Sekolah'}
                  </Badge>
                </div>

                {/* Status Absen Hari Ini */}
                <div style={{
                  marginTop: 'var(--space-4)',
                  padding: 'var(--space-3)',
                  borderRadius: 'var(--radius-md)',
                  background: 'rgba(255, 255, 255, 0.8)',
                  display: 'flex',
                  justifyContent: 'space-around',
                  fontSize: 'var(--font-size-xs)',
                }}>
                  <div>
                    <div style={{ color: 'var(--color-text-muted)' }}>Masuk Hari Ini</div>
                    <strong style={{ color: hasCheckedIn ? '#059669' : '#64748B', fontSize: 'var(--font-size-sm)' }}>
                      {myTodayRecord?.timeIn ? `${myTodayRecord.timeIn} WIB` : 'Belum Absen'}
                    </strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--color-text-muted)' }}>Pulang Hari Ini</div>
                    <strong style={{ color: hasCheckedOut ? '#2563EB' : '#64748B', fontSize: 'var(--font-size-sm)' }}>
                      {myTodayRecord?.timeOut ? `${myTodayRecord.timeOut} WIB` : '--:--'}
                    </strong>
                  </div>
                </div>
              </div>

              {gpsError && (
                <div style={{ fontSize: 'var(--font-size-xs)', color: '#B45309', background: '#FFFBEB', padding: 'var(--space-2) var(--space-3)', borderRadius: 'var(--radius-md)', marginBottom: 'var(--space-4)' }}>
                  {gpsError}
                </div>
              )}

              {/* Action Buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)', marginTop: 'var(--space-3)' }}>
                <Button
                  size="lg"
                  disabled={!isWithinGeofence || submitting || hasCheckedIn}
                  loading={submitting && !hasCheckedIn}
                  onClick={() => handleAttendance('in')}
                  style={{ background: hasCheckedIn ? '#94A3B8' : 'var(--color-success)', color: 'white' }}
                >
                  {hasCheckedIn ? `Masuk (${myTodayRecord.timeIn})` : 'Absen Masuk'}
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  disabled={!isWithinGeofence || submitting || !hasCheckedIn || hasCheckedOut}
                  loading={submitting && hasCheckedIn}
                  onClick={() => handleAttendance('out')}
                  style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
                >
                  {hasCheckedOut ? `Pulang (${myTodayRecord.timeOut})` : 'Absen Pulang'}
                </Button>
              </div>
            </>
          )}
        </Card>

        {/* Live Map Display */}
        <Card padding="0" style={{ overflow: 'hidden', height: '420px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: 'var(--space-3)', background: 'var(--color-primary-surface)', borderBottom: '1px solid var(--color-border)', fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-semibold)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Peta Geofence Sekolah</span>
            <span style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-xs)' }}>Radius: {schoolGeofence.radiusMeters}m</span>
          </div>
          <div style={{ flex: 1, position: 'relative' }}>
            <MapContainer
              center={mapCenter}
              zoom={17}
              style={{ height: '100%', width: '100%' }}
              scrollWheelZoom={false}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; OpenStreetMap'
              />

              {/* School Geofence Circle */}
              <Circle
                center={[schoolGeofence.latitude, schoolGeofence.longitude]}
                radius={schoolGeofence.radiusMeters}
                pathOptions={{
                  color: isWithinGeofence ? '#10B981' : '#EF4444',
                  fillColor: isWithinGeofence ? '#10B981' : '#EF4444',
                  fillOpacity: 0.15,
                }}
              />

              {/* User Location Marker & GPS Accuracy Ring */}
              {coords && (
                <>
                  <Marker position={[coords.latitude, coords.longitude]} />
                  {coords.accuracy > 0 && (
                    <Circle
                      center={[coords.latitude, coords.longitude]}
                      radius={Math.min(coords.accuracy, 150)}
                      pathOptions={{ color: '#2563EB', fillColor: '#3B82F6', fillOpacity: 0.1, weight: 1 }}
                    />
                  )}
                </>
              )}

              <MapRecenter target={mapCenter} />
            </MapContainer>
          </div>
        </Card>
      </div>

      {/* History Table */}
      <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 'var(--font-weight-bold)', marginBottom: 'var(--space-4)' }}>
        Riwayat Presensi Guru Hari Ini ({today})
      </h3>
      <Card padding="0">
        <Table columns={columns} data={history} emptyMessage="Belum ada riwayat presensi guru hari ini." />
      </Card>
    </div>
  );
}
