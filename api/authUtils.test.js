import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCorsOptions,
  DEFAULT_SCHOOL_GEOFENCE,
  evaluateGeofenceProximity,
  getSessionSecret,
  isHttpsRequest,
  MAX_GPS_ACCURACY_BUFFER_METERS,
  normalizeRole,
  setSessionCookie,
  signToken,
  validateGeofenceCoords,
  validateNewPassword,
  verifyToken,
} from './authUtils.js';

test('getSessionSecret evaluates lazily after env updates and stays deterministic', () => {
  const prevJwt = process.env.JWT_SECRET;
  const prevDb = process.env.DATABASE_URL;
  const prevApplet = process.env.APPLET_ID;
  try {
    delete process.env.JWT_SECRET;
    process.env.DATABASE_URL = 'postgresql://user:pass@db.example.com:5432/sia';
    const first = getSessionSecret();
    const second = getSessionSecret();
    assert.equal(first, second);
    assert.ok(first.length >= 32);

    process.env.JWT_SECRET = 'explicit-super-secret-value';
    assert.equal(getSessionSecret(), 'explicit-super-secret-value');

    delete process.env.JWT_SECRET;
    delete process.env.DATABASE_URL;
    process.env.APPLET_ID = 'applet-preview-123';
    const previewA = getSessionSecret();
    const previewB = getSessionSecret();
    assert.equal(previewA, previewB);
  } finally {
    if (prevJwt === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = prevJwt;
    if (prevDb === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = prevDb;
    if (prevApplet === undefined) delete process.env.APPLET_ID; else process.env.APPLET_ID = prevApplet;
  }
});

test('signToken and verifyToken normalize uppercase/whitespace roles cleanly', () => {
  const token = signToken({
    id: 'u001',
    username: 'admin',
    name: 'Administrator',
    role: ' ADMIN ',
  });
  const verified = verifyToken(token);
  assert.ok(verified);
  assert.equal(verified.role, 'admin');
  assert.equal(verified.capabilities.canAccessAdmin, true);
  assert.equal(normalizeRole(' Guru '), 'guru');
});

test('isHttpsRequest and setSessionCookie handle HTTPS reverse proxies and local HTTP', () => {
  assert.equal(isHttpsRequest({ headers: { 'x-forwarded-proto': 'https' } }), true);
  assert.equal(isHttpsRequest({ headers: { origin: 'https://ais-dev-demo.run.app' } }), true);
  assert.equal(isHttpsRequest({ headers: { host: 'localhost:3000' }, secure: false }), false);

  const httpsHeaders = [];
  setSessionCookie(
    { headers: { origin: 'https://ais-dev-demo.run.app' } },
    { append: (k, v) => httpsHeaders.push(`${k}: ${v}`) },
    'tok123',
    { rememberMe: true }
  );
  assert.match(httpsHeaders[0], /HttpOnly/);
  assert.match(httpsHeaders[0], /Secure/);
  assert.match(httpsHeaders[0], /SameSite=None/);
  assert.match(httpsHeaders[0], /Partitioned/);

  const httpHeaders = [];
  setSessionCookie(
    { headers: { host: 'localhost:3000' }, secure: false },
    { append: (k, v) => httpHeaders.push(`${k}: ${v}`) },
    'tok123',
    { rememberMe: true }
  );
  assert.match(httpHeaders[0], /SameSite=Lax/);
  assert.doesNotMatch(httpHeaders[0], /Partitioned/);
});

test('validateNewPassword blocks weak breached defaults and accepts strong passwords', () => {
  assert.equal(validateNewPassword('admin123', 'old').valid, false);
  assert.equal(validateNewPassword('short', 'old').valid, false);
  assert.equal(validateNewPassword('Mu4ra#2026Aman', 'Mu4ra#2026Aman').valid, false);
  assert.equal(validateNewPassword('Mu4ra#2026Aman', 'admin123').valid, true);
});

test('createCorsOptions permits same-origin custom domains and rejects untrusted third-party origins', async () => {
  const delegate = createCorsOptions();
  const check = (req) => new Promise((resolve, reject) => {
    delegate(req, (err, opts) => (err ? reject(err) : resolve(opts)));
  });

  const sameOriginCustom = await check({
    headers: { origin: 'https://sia.myschool.com', host: 'sia.myschool.com' },
  });
  assert.equal(sameOriginCustom.origin, true);

  const untrusted = await check({
    headers: { origin: 'https://evil.example.org', host: 'sia.myschool.com' },
  });
  assert.equal(untrusted.origin, false);
});

test('validateGeofenceCoords parses lat/lng aliases and optional positive accuracy safely', () => {
  const withAccuracy = validateGeofenceCoords({ lat: -6.51945, lng: 110.77833, accuracy: 24.6 });
  assert.deepEqual(withAccuracy, { latitude: -6.51945, longitude: 110.77833, accuracy: 25 });

  const withNegativeAccuracy = validateGeofenceCoords({ latitude: -6.51945, longitude: 110.77833, accuracy: -15 });
  assert.equal(withNegativeAccuracy.accuracy, 0);

  assert.equal(validateGeofenceCoords({ latitude: 95, longitude: 110 }), null);
});

test('evaluateGeofenceProximity allows bounded indoor GPS drift while blocking spoofed accuracy outside radius', () => {
  const geofence = { ...DEFAULT_SCHOOL_GEOFENCE, radiusMeters: 250 };

  // Directly inside school center
  const center = evaluateGeofenceProximity(
    { latitude: geofence.latitude, longitude: geofence.longitude, accuracy: 12 },
    geofence
  );
  assert.equal(center.valid, true);
  assert.equal(center.isWithin, true);
  assert.equal(center.distanceMeters, 0);

  // ~265m from school center with indoor GPS accuracy 25m -> allowed (250 + 25 = 275m)
  const boundaryIndoor = evaluateGeofenceProximity(
    { latitude: geofence.latitude + 0.00238, longitude: geofence.longitude, accuracy: 25 },
    geofence
  );
  assert.equal(boundaryIndoor.valid, true);
  assert.ok(boundaryIndoor.distanceMeters > 250 && boundaryIndoor.distanceMeters <= 275);
  assert.equal(boundaryIndoor.accuracyBufferMeters, 25);
  assert.equal(boundaryIndoor.isWithin, true);

  // ~500m outside school trying to spoof huge accuracy=5000m -> strictly capped at 35m and rejected!
  const spoofedOutside = evaluateGeofenceProximity(
    { latitude: geofence.latitude + 0.0045, longitude: geofence.longitude, accuracy: 5000 },
    geofence
  );
  assert.equal(spoofedOutside.valid, true);
  assert.equal(spoofedOutside.accuracyBufferMeters, MAX_GPS_ACCURACY_BUFFER_METERS);
  assert.equal(spoofedOutside.allowedMeters, 250 + MAX_GPS_ACCURACY_BUFFER_METERS);
  assert.equal(spoofedOutside.isWithin, false);
});
