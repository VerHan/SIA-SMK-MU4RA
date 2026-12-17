import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { createPortalApiApp } from './portalBackend.js';

async function withTestServer(fn, options = {}) {
  const app = createPortalApiApp({ prisma: null, ...options });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('portalBackend exposes isolated health & public config and blocks SIA teacher logins', async () => {
  await withTestServer(async (baseUrl) => {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.service, 'smk-mu4ra-web-profil');

    const ppdbCfg = await fetch(`${baseUrl}/api/ppdb/public-config`).then((r) => r.json());
    assert.equal(ppdbCfg.success, true);
    assert.ok(ppdbCfg.data?.challenge?.question);

    const omittedTeacherRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'guru1', password: 'guru123' }),
    });
    assert.equal(omittedTeacherRes.status, 401);

    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin123' }),
    });
    const adminLogin = await adminLoginRes.json();
    assert.equal(adminLoginRes.status, 200);
    assert.equal(adminLogin.success, true);
    assert.equal(adminLogin.user.role, 'admin');
  });

  await withTestServer(
    async (baseUrl) => {
      const teacherRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'guru1', password: 'guru123' }),
      });
      assert.equal(teacherRes.status, 403);
    },
    { seedUsersOverride: [{ id: 'u-guru-1', username: 'guru1', password: 'guru123', name: 'Pak Guru', role: 'guru' }] }
  );
});

test('portalBackend bridge routes reject unauthorized requests and accept valid X-Portal-Sync-Key', async () => {
  const prevSecret = process.env.PORTAL_SYNC_SECRET;
  process.env.PORTAL_SYNC_SECRET = 'portal-sync-test-secret-0123456789';
  try {
    await withTestServer(async (baseUrl) => {
      const unauth = await fetch(`${baseUrl}/api/bridge/ppdb-accepted`);
      assert.equal(unauth.status, 401);

      const submitRes = await fetch(`${baseUrl}/api/bridge/editorial-submission`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Portal-Sync-Key': process.env.PORTAL_SYNC_SECRET,
        },
        body: JSON.stringify({
          title: 'Kegiatan Uji Kompetensi Kejuruan',
          content: 'Pelaksanaan uji kompetensi jurusan Teknik Otomotif bersama mitra industri tahun ini berjalan lancar.',
          category: 'Prestasi',
          author: 'Guru Pengirim',
        }),
      });
      const submitJson = await submitRes.json();
      assert.equal(submitRes.status, 200);
      assert.equal(submitJson.success, true);
      assert.equal(submitJson.data.status, 'menunggu_review');
      assert.equal(submitJson.data.visibility, 'publik');

      const ppdbRes = await fetch(`${baseUrl}/api/bridge/ppdb-accepted`, {
        headers: { 'X-Portal-Sync-Key': process.env.PORTAL_SYNC_SECRET },
      });
      const ppdbJson = await ppdbRes.json();
      assert.equal(ppdbRes.status, 200);
      assert.equal(ppdbJson.success, true);
      assert.ok(Array.isArray(ppdbJson.data));
      assert.ok(ppdbJson.data.every((item) => item.status === 'Diterima'));
    });
  } finally {
    if (prevSecret === undefined) delete process.env.PORTAL_SYNC_SECRET;
    else process.env.PORTAL_SYNC_SECRET = prevSecret;
  }
});
