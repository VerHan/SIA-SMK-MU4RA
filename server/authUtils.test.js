import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUserCapabilities,
  createCorsOptions,
  DEFAULT_SCHOOL_GEOFENCE,
  evaluateGeofenceProximity,
  FUNCTIONAL_ROLES,
  getSessionSecret,
  isHttpsRequest,
  isTeacherAssignedToPair,
  MAX_GPS_ACCURACY_BUFFER_METERS,
  normalizeRole,
  resolveFunctionalRoles,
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

test('resolveFunctionalRoles supports explicit multi-role arrays and backward-compatible legacy fallback', () => {
  assert.deepEqual(FUNCTIONAL_ROLES, [
    'kepsek',
    'wakasek_kesiswaan',
    'wakasek_kurikulum',
    'guru_piket',
    'wali_kelas',
    'guru_mapel',
  ]);

  const explicit = resolveFunctionalRoles({
    role: 'guru',
    roles: ['KEPSEK', 'wakasek_kesiswaan', 'guru_piket', 'wali_kelas', 'unknown_role'],
  });
  assert.deepEqual(explicit, ['kepsek', 'wakasek_kesiswaan', 'guru_piket', 'wali_kelas']);

  const legacyGuruPiketWali = resolveFunctionalRoles(
    { role: 'guru', roles: [], isPiket: true },
    [{ id: 'k1', name: 'X TKR 1' }]
  );
  assert.ok(legacyGuruPiketWali.includes('guru_piket'));
  assert.ok(legacyGuruPiketWali.includes('wali_kelas'));
  assert.ok(legacyGuruPiketWali.includes('guru_mapel'));
  assert.ok(!legacyGuruPiketWali.includes('kepsek'));
});

test('buildUserCapabilities enforces granular permissions for combined and single functional roles', () => {
  const piketOnly = buildUserCapabilities(
    { role: 'guru', roles: ['guru_piket'] },
    []
  );
  assert.equal(piketOnly.canInputPiket, true);
  assert.equal(piketOnly.canTeachSubjects, false);
  assert.equal(piketOnly.canInputGrades, false);
  assert.equal(piketOnly.canSuperviseClasses, false);
  assert.equal(piketOnly.canMonitorHomeroom, false);
  assert.equal(piketOnly.canSubmitPublicNews, true);
  assert.equal(piketOnly.canPublishInternalNews, false);
  assert.equal(piketOnly.canModeratePortalNews, false);

  const wakasekKesiswaan = buildUserCapabilities(
    { role: 'guru', roles: ['wakasek_kesiswaan', 'guru_mapel'] },
    []
  );
  assert.equal(wakasekKesiswaan.canSubmitPublicNews, true);
  assert.equal(wakasekKesiswaan.canPublishInternalNews, true);
  assert.equal(wakasekKesiswaan.isWakasekKesiswaan, true);
  assert.equal(wakasekKesiswaan.canModeratePortalNews, false);

  const guardian = buildUserCapabilities(
    { role: 'wali_murid', studentId: 's1' },
    []
  );
  assert.equal(guardian.canSubmitPublicNews, false);
  assert.equal(guardian.canPublishInternalNews, false);

  const waliWithoutClass = buildUserCapabilities(
    { role: 'guru', roles: ['wali_kelas'] },
    []
  );
  assert.equal(waliWithoutClass.canMonitorHomeroom, false);

  const combinedTeacher = buildUserCapabilities(
    { role: 'guru', roles: ['kepsek', 'guru_piket', 'wali_kelas', 'guru_mapel'] },
    [{ id: 'k1', name: 'X TKR 1' }]
  );
  assert.equal(combinedTeacher.canSuperviseClasses, true);
  assert.equal(combinedTeacher.canInputPiket, true);
  assert.equal(combinedTeacher.canMonitorHomeroom, true);
  assert.equal(combinedTeacher.canTeachSubjects, true);
  assert.equal(combinedTeacher.canInputMapel, true);
  assert.equal(combinedTeacher.canInputGrades, true);
  assert.equal(combinedTeacher.canPublishInternalNews, true);
});

test('isTeacherAssignedToPair isolates shared subjects across teachers and allows multi-subject teachers', () => {
  // Teacher A teaches Matematika in X TKR 1 & X TKR 2, and Bahasa Inggris in XI TSM 1
  const teacherA = {
    role: 'guru',
    roles: ['guru_mapel'],
    teachingAssignments: [
      { subjectId: 'mp_mtk', subjectName: 'Matematika', kelasId: 'k_xtkr1', kelasName: 'X TKR 1' },
      { subjectId: 'mp_mtk', subjectName: 'Matematika', kelasId: 'k_xtkr2', kelasName: 'X TKR 2' },
      { subjectId: 'mp_bing', subjectName: 'Bahasa Inggris', kelasId: 'k_xitsm1', kelasName: 'XI TSM 1' },
    ],
  };

  // Allowed pairs for Teacher A
  assert.equal(isTeacherAssignedToPair(teacherA, { subjectId: 'mp_mtk', kelasId: 'k_xtkr1' }), true);
  assert.equal(isTeacherAssignedToPair(teacherA, { subjectName: 'Matematika', kelasName: 'X TKR 2' }), true);
  assert.equal(isTeacherAssignedToPair(teacherA, { subjectName: 'Bahasa Inggris', className: 'XI TSM 1' }), true);

  // Blocked pairs: Matematika in another teacher's class (XI TSM 1), or wrong subject in X TKR 1
  assert.equal(isTeacherAssignedToPair(teacherA, { subjectId: 'mp_mtk', kelasId: 'k_xitsm1' }), false);
  assert.equal(isTeacherAssignedToPair(teacherA, { subjectName: 'Bahasa Inggris', kelasName: 'X TKR 1' }), false);

  // Admin always allowed
  assert.equal(isTeacherAssignedToPair({ role: 'admin', teachingAssignments: [] }, { subjectId: 'mp_mtk', kelasId: 'k_xitsm1' }), true);
});

test('signToken and verifyToken preserve multi-role functional roles and teachingAssignments', () => {
  const token = signToken({
    id: 'u_multi',
    username: 'guru_multi',
    name: 'Ahmad Multi',
    role: 'guru',
    roles: ['kepsek', 'guru_mapel'],
    teachingAssignments: [
      { subjectId: 'mp1', subjectName: 'Matematika', kelasId: 'k1', kelasName: 'X TKR 1' },
    ],
  });
  const verified = verifyToken(token);
  assert.ok(verified);
  assert.deepEqual(verified.roles, ['kepsek', 'guru_mapel']);
  assert.equal(verified.capabilities.canSuperviseClasses, true);
  assert.equal(verified.capabilities.canTeachSubjects, true);
  assert.equal(verified.teachingAssignments.length, 1);
  assert.equal(verified.teachingAssignments[0].subjectId, 'mp1');
  assert.equal(verified.teachingAssignments[0].kelasName, 'X TKR 1');
});

