import { useState, useEffect, useCallback } from 'react';
import { SCHOOL_GEOFENCE as DEFAULT_GEOFENCE } from '../config/constants';
import { getGeofenceSettings, updateGeofenceSettings } from '../services/api';
import { useAuth } from './useAuth';

const SETTINGS_KEY = 'sia_settings';

function readCachedGeofence() {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.geofence?.latitude === -6.5295) {
        parsed.geofence = DEFAULT_GEOFENCE;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(parsed));
      }
      if (parsed.geofence) return parsed;
    }
  } catch (error) {
    console.error('Failed to parse settings from localStorage', error);
  }
  return { geofence: DEFAULT_GEOFENCE };
}

function persistGeofenceCache(nextSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(nextSettings));
  } catch {
    /* Abaikan */
  }
}

export function useSettings() {
  const { isAuthenticated } = useAuth();
  const [settings, setSettings] = useState(() => readCachedGeofence());
  const [loadingSettings, setLoadingSettings] = useState(true);

  const refreshGeofence = useCallback(async () => {
    try {
      const res = await getGeofenceSettings();
      if (res?.success && res.data) {
        setSettings((prev) => {
          const next = { ...prev, geofence: res.data };
          persistGeofenceCache(next);
          return next;
        });
      }
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoadingSettings(false);
      return undefined;
    }

    refreshGeofence();

    const handleRealtime = (event) => {
      const type = event?.detail?.type;
      if (type === 'geofence:updated' || type === 'sync:resumed') {
        const inlineGeofence = event?.detail?.geofence;
        if (
          inlineGeofence &&
          Number.isFinite(Number(inlineGeofence.latitude)) &&
          Number.isFinite(Number(inlineGeofence.longitude)) &&
          Number.isFinite(Number(inlineGeofence.radiusMeters))
        ) {
          setSettings((prev) => {
            const next = { ...prev, geofence: inlineGeofence };
            persistGeofenceCache(next);
            return next;
          });
        } else {
          refreshGeofence();
        }
      }
    };

    window.addEventListener('sia-realtime-update', handleRealtime);
    return () => {
      window.removeEventListener('sia-realtime-update', handleRealtime);
    };
  }, [isAuthenticated, refreshGeofence]);

  const syncGeofenceFromServer = useCallback((serverGeofence) => {
    if (
      !serverGeofence ||
      !Number.isFinite(Number(serverGeofence.latitude)) ||
      !Number.isFinite(Number(serverGeofence.longitude)) ||
      !Number.isFinite(Number(serverGeofence.radiusMeters))
    ) {
      return;
    }
    const normalized = {
      latitude: Number(serverGeofence.latitude),
      longitude: Number(serverGeofence.longitude),
      radiusMeters: Number(serverGeofence.radiusMeters),
    };
    setSettings((prev) => {
      const next = { ...prev, geofence: normalized };
      persistGeofenceCache(next);
      return next;
    });
  }, []);

  const updateGeofence = useCallback(async (newGeofence) => {
    const res = await updateGeofenceSettings(newGeofence);
    if (res?.success && res.data) {
      syncGeofenceFromServer(res.data);
      return { success: true, data: res.data, message: res.message };
    }
    return { success: false, error: res?.error || 'Gagal menyimpan pengaturan geofence.' };
  }, [syncGeofenceFromServer]);

  return { settings, loadingSettings, updateGeofence, refreshGeofence, syncGeofenceFromServer };
}
