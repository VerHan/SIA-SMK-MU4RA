import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEditorialReviewAction,
  decodeEditorialRecord,
  EDITORIAL_INTERNAL_CATEGORIES,
  EDITORIAL_PUBLIC_CATEGORIES,
  isVisibleToInternalUser,
  isVisibleToPublic,
  sanitizeEditorialImageUrl,
  sortEditorialList,
  toPublicArticleView,
  validateAndPrepareEditorialPayload,
} from './editorialService.js';

const regularTeacher = {
  id: 'u_guru_1',
  name: 'Ahmad Fauzi, S.Pd.',
  role: 'guru',
  roles: ['guru_mapel'],
};

const wakasekKesiswaan = {
  id: 'u_waka_1',
  name: 'Siti Rahmawati, S.Pd.',
  role: 'guru',
  roles: ['wakasek_kesiswaan', 'guru_mapel'],
};

const adminUser = {
  id: 'u_admin_1',
  name: 'Admin Profil',
  role: 'admin',
  roles: [],
};

const guardianUser = {
  id: 'u_wali_1',
  name: 'Bapak Hendra',
  role: 'wali_murid',
  studentId: 's_1',
};

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('Patent category lists match 6 Public and 3 Internal categories', () => {
  assert.equal(EDITORIAL_PUBLIC_CATEGORIES.length, 6);
  assert.equal(EDITORIAL_INTERNAL_CATEGORIES.length, 3);
});

test('Regular teacher can only submit Public articles to review queue and is blocked from Internal or self-publishing', () => {
  // Attempt to submit Internal notice -> strictly blocked (403)
  const blockedInternal = validateAndPrepareEditorialPayload(
    {
      title: 'Undangan Rapat Guru Besok',
      content: 'Diharapkan seluruh guru hadir rapat evaluasi kurikulum besok pukul 13.00 WIB.',
      visibility: 'internal',
      category: 'Rapat & Kedinasan',
    },
    regularTeacher
  );
  assert.equal(blockedInternal.valid, false);
  assert.equal(blockedInternal.statusCode, 403);

  // Attempt to self-publish & pin Public article -> forced to menunggu_review + unpinned + isPublished=false
  const teacherPublic = validateAndPrepareEditorialPayload(
    {
      title: 'Praktik Pengukuran Energi IPAS Kelas X TKR',
      content: 'Hari ini siswa kelas X TKR melaksanakan praktik pengukuran rangkaian energi bersama guru IPAS di bengkel.',
      visibility: 'publik',
      category: 'Pembelajaran & Praktik',
      majorTag: 'TKR',
      status: 'tayang',
      pinned: true,
      gallery: [{ url: TINY_PNG_DATA_URL, caption: 'Siswa praktik pengukuran' }],
    },
    regularTeacher
  );
  assert.equal(teacherPublic.valid, true);
  assert.equal(teacherPublic.status, 'menunggu_review');
  assert.equal(teacherPublic.dbFields.isPublished, false);

  const decoded = decodeEditorialRecord({ id: 'art_1', ...teacherPublic.dbFields });
  assert.equal(decoded.status, 'menunggu_review');
  assert.equal(decoded.pinned, false);
  assert.equal(decoded.majorTag, 'TKR');
  assert.equal(decoded.gallery.length, 1);
  assert.equal(decoded.authorUserId, regularTeacher.id);
  assert.equal(isVisibleToPublic(decoded), false);
});

test('Wakasek Kesiswaan can publish Internal notices immediately with audience & expiry isolation', () => {
  const internalNotice = validateAndPrepareEditorialPayload(
    {
      title: 'Rapat Koordinasi Persiapan UTS Semester Genap',
      content: 'Mohon kehadiran seluruh Bapak/Ibu guru di ruang rapat pukul 13.00 WIB membawa perangkat soal.',
      visibility: 'internal',
      category: 'Rapat & Kedinasan',
      audience: 'guru_staff',
      pinned: true,
      expiresAt: '2026-12-20',
    },
    wakasekKesiswaan
  );
  assert.equal(internalNotice.valid, true);
  assert.equal(internalNotice.status, 'tayang');
  assert.equal(internalNotice.dbFields.isPublished, false); // NEVER leaked as public published!

  const decoded = decodeEditorialRecord({ id: 'int_1', ...internalNotice.dbFields });
  assert.equal(isVisibleToPublic(decoded), false);
  assert.equal(isVisibleToInternalUser(decoded, regularTeacher, { todayYmd: '2026-12-14' }), true);
  assert.equal(isVisibleToInternalUser(decoded, guardianUser, { todayYmd: '2026-12-14' }), false); // guru_staff excluded from wali_murid
  assert.equal(isVisibleToInternalUser(decoded, regularTeacher, { todayYmd: '2026-12-21' }), false); // auto-expired!
});

test('Portal Admin can revise, approve, pin, and archive queued articles with clean public projection', () => {
  const submitted = validateAndPrepareEditorialPayload(
    {
      title: 'Karya Poster Digital Siswa XI DKV',
      content: 'Siswa kelas XI DKV menyelesaikan proyek desain poster kampanye lingkungan sekolah hari ini.',
      visibility: 'publik',
      category: 'Pembelajaran & Praktik',
      majorTag: 'DKV',
    },
    regularTeacher
  );
  const queued = decodeEditorialRecord({ id: 'art_2', ...submitted.dbFields });

  // Revise requires non-empty reviewNote
  const badRevise = applyEditorialReviewAction(queued, { action: 'revise', reviewNote: '' }, adminUser);
  assert.equal(badRevise.valid, false);

  const revised = applyEditorialReviewAction(
    queued,
    { action: 'revise', reviewNote: 'Mohon tambahkan 1 foto hasil karya siswa.' },
    adminUser
  );
  assert.equal(revised.valid, true);
  const decodedRevised = decodeEditorialRecord({ id: 'art_2', ...revised.dbFields });
  assert.equal(decodedRevised.status, 'revisi');
  assert.equal(decodedRevised.reviewNote, 'Mohon tambahkan 1 foto hasil karya siswa.');

  // Approve -> tayang & visible to public
  const approved = applyEditorialReviewAction(decodedRevised, { action: 'approve' }, adminUser);
  assert.equal(approved.valid, true);
  const decodedApproved = decodeEditorialRecord({ id: 'art_2', ...approved.dbFields });
  assert.equal(decodedApproved.status, 'tayang');
  assert.equal(decodedApproved.reviewNote, '');
  assert.equal(isVisibleToPublic(decodedApproved), true);

  const publicView = toPublicArticleView(decodedApproved);
  assert.equal('reviewNote' in publicView, false);
  assert.equal('authorUserId' in publicView, false);

  // Archive -> hidden from public
  const archived = applyEditorialReviewAction(decodedApproved, { action: 'archive' }, adminUser);
  const decodedArchived = decodeEditorialRecord({ id: 'art_2', ...archived.dbFields });
  assert.equal(decodedArchived.status, 'arsip');
  assert.equal(isVisibleToPublic(decodedArchived), false);
});

test('Image validator blocks SVG XSS, javascript URLs, and enforces 3-photo limit', () => {
  assert.equal(sanitizeEditorialImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeEditorialImageUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4='), null);
  assert.equal(sanitizeEditorialImageUrl(TINY_PNG_DATA_URL), TINY_PNG_DATA_URL);
  assert.equal(sanitizeEditorialImageUrl('/images/jurusan_dkv.jpg'), '/images/jurusan_dkv.jpg');

  const tooManyPhotos = validateAndPrepareEditorialPayload(
    {
      title: 'Dokumentasi Praktik Bengkel',
      content: 'Kegiatan praktik servis berkala mesin mobil injeksi bersama instruktur industri.',
      visibility: 'publik',
      category: 'Pembelajaran & Praktik',
      gallery: [
        { url: '/images/1.jpg' },
        { url: '/images/2.jpg' },
        { url: '/images/3.jpg' },
        { url: '/images/4.jpg' },
      ],
    },
    regularTeacher
  );
  assert.equal(tooManyPhotos.valid, false);
  assert.equal(tooManyPhotos.statusCode, 400);
});

test('Legacy rows without metadata header decode cleanly and sort pinned-first', () => {
  const legacy = decodeEditorialRecord({
    id: 'old_1',
    title: 'Juara LKS Provinsi',
    excerpt: 'Tim TKR meraih juara.',
    content: 'Siswa SMK MU4RA berhasil meraih juara LKS tingkat provinsi.',
    category: 'Kegiatan',
    author: 'Admin',
    date: '2026-05-01',
    image: '/images/juara.jpg',
    isPublished: true,
  });
  assert.equal(legacy.category, 'Kesiswaan & Ekskul');
  assert.equal(legacy.status, 'tayang');
  assert.equal(legacy.visibility, 'publik');
  assert.equal(isVisibleToPublic(legacy), true);

  const sorted = sortEditorialList([
    { id: 'newer', date: '2026-12-10', pinned: false },
    { id: 'older_pinned', date: '2026-11-01', pinned: true },
  ]);
  assert.equal(sorted[0].id, 'older_pinned');
});
