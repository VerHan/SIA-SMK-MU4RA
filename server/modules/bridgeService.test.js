import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBridgeSecretValid,
  prepareBridgeEditorialPayload,
  toBridgeAcceptedPpdbDto,
  validateBridgeTargetUrl,
  verifyBridgeSecretHeader,
} from './bridgeService.js';
import { decodeEditorialRecord } from './editorialService.js';

test('verifyBridgeSecretHeader rejects weak, missing, and mismatched secrets safely', () => {
  const strongSecret = 'mu4ra_super_secret_bridge_token_2026';
  assert.equal(isBridgeSecretValid('short'), false);
  assert.equal(isBridgeSecretValid(strongSecret), true);
  assert.equal(verifyBridgeSecretHeader(strongSecret, strongSecret), true);
  assert.equal(verifyBridgeSecretHeader('wrong_token_value_123456789', strongSecret), false);
  assert.equal(verifyBridgeSecretHeader('', strongSecret), false);
  assert.equal(verifyBridgeSecretHeader('short', 'short'), false);
});

test('validateBridgeTargetUrl blocks SSRF targets and requires HTTPS in production', () => {
  assert.equal(validateBridgeTargetUrl('https://smkmu4rabangsri.sch.id', { isProduction: true }).valid, true);
  assert.equal(validateBridgeTargetUrl('http://smkmu4rabangsri.sch.id', { isProduction: true }).valid, false);
  assert.equal(validateBridgeTargetUrl('http://169.254.169.254', { isProduction: true }).valid, false);
  assert.equal(validateBridgeTargetUrl('https://10.0.0.5', { isProduction: true }).valid, false);
  assert.equal(validateBridgeTargetUrl('https://user:pass@smkmu4rabangsri.sch.id', { isProduction: true }).valid, false);
  assert.equal(validateBridgeTargetUrl('http://localhost:3001/', { isProduction: false }).valid, true);
  assert.equal(validateBridgeTargetUrl('http://localhost:3001/', { isProduction: true }).valid, false);
});

test('prepareBridgeEditorialPayload forces public visibility and moderation queue status', () => {
  const prepared = prepareBridgeEditorialPayload({
    externalId: 'sia-art-101',
    title: 'Praktik Sistem Injeksi Sepeda Motor Kelas XI TSM',
    content: 'Siswa kelas XI TSM melaksanakan praktik diagnosis injeksi PGM-FI di bengkel otomotif sekolah.',
    category: 'Pembelajaran & Praktik',
    majorTag: 'tsm',
    visibility: 'internal', // malicious/unintended attempt must be overridden
    status: 'tayang',       // remote caller must never bypass moderation
    pinned: true,
    author: 'Budi Santoso, S.Pd',
  });

  assert.equal(prepared.valid, true);
  assert.equal(prepared.dbFields.isPublished, false);

  const decoded = decodeEditorialRecord({ id: 'new-1', ...prepared.dbFields });
  assert.equal(decoded.visibility, 'publik');
  assert.equal(decoded.status, 'menunggu_review');
  assert.equal(decoded.pinned, false);
  assert.equal(decoded.majorTag, 'TSM');
});

test('toBridgeAcceptedPpdbDto strips internal notes and formats gender safely', () => {
  const dto = toBridgeAcceptedPpdbDto({
    id: 'ppdb-1',
    regNumber: 'PPDB-2026-0042',
    name: 'Ahmad Fauzi',
    gender: 'P',
    schoolOrigin: 'SMPN 1 Bangsri',
    majorChoice: 'DKV',
    track: 'Prestasi',
    phoneStudent: '081234567890',
    phoneParent: '081298765432',
    address: 'Wedelan, Bangsri',
    status: 'Diterima',
    notes: '[LOKET_OFFLINE] Catatan rahasia panitia',
  });

  assert.equal(dto.regNumber, 'PPDB-2026-0042');
  assert.equal(dto.gender, 'P');
  assert.equal(dto.source, 'Offline');
  assert.equal('notes' in dto, false);
});
