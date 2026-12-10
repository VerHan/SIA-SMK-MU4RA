/* ============================================================
   geolocation.js — Unified Client Geolocation & Geofence Utility
   Menyamakan perhitungan jarak, toleransi drift GPS indoor (max 35m),
   dan pengambilan lokasi otomatis (high-accuracy -> standard fallback)
   untuk halaman Mobile, Desktop, dan Pengaturan Admin.
   ============================================================ */

export const MAX_GPS_ACCURACY_BUFFER_METERS = 35;

/**
 * Hitung jarak Haversine dalam meter bulat (identik dengan server).
 */
export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Evaluasi posisi client terhadap geofence sekolah (aturan identik dengan server).
 */
export function evaluateClientGeofence(coords, geofence) {
  if (!coords || !geofence) {
    return {
      distanceMeters: null,
      accuracyMeters: 0,
      accuracyBufferMeters: 0,
      radiusMeters: Number(geofence?.radiusMeters) || 250,
      isWithin: false,
    };
  }
  const lat = Number(coords.latitude ?? coords.lat);
  const lng = Number(coords.longitude ?? coords.lng);
  const targetLat = Number(geofence.latitude);
  const targetLng = Number(geofence.longitude);
  const radiusMeters = Number(geofence.radiusMeters) || 250;

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(targetLat) ||
    !Number.isFinite(targetLng)
  ) {
    return {
      distanceMeters: null,
      accuracyMeters: 0,
      accuracyBufferMeters: 0,
      radiusMeters,
      isWithin: false,
    };
  }

  const distanceMeters = calculateDistanceMeters(lat, lng, targetLat, targetLng);
  const rawAcc = Number(coords.accuracy);
  const accuracyMeters = Number.isFinite(rawAcc) && rawAcc > 0 ? Math.round(rawAcc) : 0;
  const accuracyBufferMeters = Math.min(accuracyMeters, MAX_GPS_ACCURACY_BUFFER_METERS);
  const isWithin = distanceMeters <= radiusMeters + accuracyBufferMeters;

  return {
    distanceMeters,
    accuracyMeters,
    accuracyBufferMeters,
    radiusMeters,
    isWithin,
  };
}

function mapGeolocationError(err) {
  if (!err) {
    return { code: 'UNKNOWN', message: 'Gagal mendeteksi lokasi GPS. Silakan coba lagi.' };
  }
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return {
        code: 'PERMISSION_DENIED',
        message: 'Izin lokasi ditolak oleh browser. Aktifkan izin lokasi untuk situs ini di pengaturan browser lalu coba lagi.',
      };
    case err.POSITION_UNAVAILABLE:
      return {
        code: 'POSITION_UNAVAILABLE',
        message: 'Sinyal GPS tidak tersedia. Pastikan layanan Lokasi/GPS pada perangkat sudah aktif lalu coba lagi.',
      };
    case err.TIMEOUT:
      return {
        code: 'TIMEOUT',
        message: 'Waktu pencarian sinyal GPS habis. Coba dekati jendela/area terbuka lalu tekan Deteksi Lokasi lagi.',
      };
    default:
      return {
        code: 'UNKNOWN',
        message: `Gagal mendapatkan lokasi: ${err.message || 'kesalahan perangkat GPS'}.`,
      };
  }
}

/**
 * Ambil lokasi perangkat dengan strategi 2-tahap:
 * 1) High-accuracy (GPS satelit) dengan timeout 10 detik
 * 2) Otomatis fallback ke balanced/network location (Wi-Fi/cell) jika timeout atau indoor
 */
export function requestCurrentPosition() {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      resolve({
        ok: false,
        code: 'INSECURE_CONTEXT',
        message: 'Akses GPS memerlukan koneksi aman (HTTPS). Buka aplikasi melalui alamat HTTPS resmi sekolah.',
      });
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        ok: false,
        code: 'UNSUPPORTED',
        message: 'Browser Anda tidak mendukung fitur GPS/Geolocation. Gunakan Chrome atau Safari terbaru.',
      });
      return;
    }

    const handleSuccess = (pos, mode) => {
      const latitude = Number(pos?.coords?.latitude);
      const longitude = Number(pos?.coords?.longitude);
      const rawAcc = Number(pos?.coords?.accuracy);
      const accuracy = Number.isFinite(rawAcc) && rawAcc > 0 ? Math.round(rawAcc) : 0;

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        resolve({
          ok: false,
          code: 'INVALID_COORDS',
          message: 'Perangkat mengembalikan koordinat GPS yang tidak valid. Silakan coba deteksi ulang.',
        });
        return;
      }

      resolve({
        ok: true,
        mode,
        coords: {
          latitude,
          longitude,
          lat: latitude,
          lng: longitude,
          accuracy,
        },
      });
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => handleSuccess(pos, 'high_accuracy'),
      (err) => {
        if (err && (err.code === err.TIMEOUT || err.code === err.POSITION_UNAVAILABLE)) {
          navigator.geolocation.getCurrentPosition(
            (pos) => handleSuccess(pos, 'balanced_fallback'),
            (fallbackErr) => {
              const mapped = mapGeolocationError(fallbackErr || err);
              resolve({ ok: false, ...mapped });
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 30000 }
          );
          return;
        }
        const mapped = mapGeolocationError(err);
        resolve({ ok: false, ...mapped });
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 10000 }
    );
  });
}
