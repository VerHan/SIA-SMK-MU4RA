import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPpdbChallenge,
  decodePpdbRecord,
  encodePpdbNotesWithSource,
  generateUniqueRegNumber,
  getFeeBreakdownForMajor,
  normalizeIndonesianPhone,
  sanitizePpdbConfig,
  signPpdbPacketToken,
  validatePpdbSubmission,
  verifyPpdbChallenge,
  verifyPpdbPacketToken,
} from './ppdbService.js';

test('stateless PPDB QR packet token signs, verifies, and rejects tampering/expiration', () => {
  const { token, expiresAt } = signPpdbPacketToken('ppdb-rec-123');
  assert.ok(token.includes('.'));
  assert.ok(expiresAt);

  const verified = verifyPpdbPacketToken(token);
  assert.equal(verified.valid, true);
  assert.equal(verified.id, 'ppdb-rec-123');

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyPpdbPacketToken(tampered).valid, false);
});

test('PPDB math challenge verifies correct answer and blocks wrong or tampered answers', () => {
  const ch = createPpdbChallenge();
  const [a, b] = ch.question.split('+').map((s) => Number(s.trim()));
  assert.equal(verifyPpdbChallenge(ch.challengeToken, String(a + b)).valid, true);
  assert.equal(verifyPpdbChallenge(ch.challengeToken, String(a + b + 1)).valid, false);
  assert.equal(verifyPpdbChallenge('bad.token', String(a + b)).valid, false);
});

test('validatePpdbSubmission blocks honeypot, validates WA format, and supports offline admin mode', () => {
  const ch = createPpdbChallenge();
  const [a, b] = ch.question.split('+').map((s) => Number(s.trim()));

  const botAttempt = validatePpdbSubmission({
    name: 'Bot Test',
    schoolOrigin: 'SMP 1',
    majorChoice: 'TKR',
    phoneStudent: '081234567890',
    address: 'Desa Bangsri RT 01',
    website: 'http://spam.example',
    challengeToken: ch.challengeToken,
    challengeAnswer: String(a + b),
  });
  assert.equal(botAttempt.valid, false);

  const okOnline = validatePpdbSubmission({
    name: 'Ahmad Fadilah',
    gender: 'L',
    schoolOrigin: 'SMP Negeri 1 Bangsri',
    majorChoice: 'dkv',
    phoneStudent: '+62 812-3456-7890',
    phoneParent: '0819 8765 4321',
    address: 'Desa Bangsri RT 02 RW 03',
    challengeToken: ch.challengeToken,
    challengeAnswer: String(a + b),
  });
  assert.equal(okOnline.valid, true);
  assert.equal(okOnline.data.majorChoice, 'DKV');
  assert.equal(okOnline.data.phoneStudent, '081234567890');
  assert.equal(okOnline.data.phoneParent, '081987654321');

  const okOffline = validatePpdbSubmission(
    {
      name: 'Siti Aminah',
      gender: 'P',
      schoolOrigin: 'MTs Muhammadiyah Bangsri',
      majorChoice: 'TSM',
      phoneStudent: '085612345678',
      address: 'Bangsri Jepara',
    },
    { isOfflineAdmin: true }
  );
  assert.equal(okOffline.valid, true);
});

test('generateUniqueRegNumber retries collisions and formats 5-digit suffix', async () => {
  let checks = 0;
  const reg = await generateUniqueRegNumber(2026, async () => {
    checks += 1;
    return checks === 1;
  });
  assert.match(reg, /^PPDB-2026-\d{5}$/);
  assert.equal(checks, 2);
});

test('encode/decode PPDB offline marker and per-major fee calculations work cleanly', () => {
  const encoded = encodePpdbNotesWithSource('Bawa SKL menyusul', 'Offline');
  const decoded = decodePpdbRecord({
    id: '1',
    regNumber: 'PPDB-2026-12345',
    name: 'Budi',
    majorChoice: 'TITL',
    notes: encoded,
    createdAt: new Date(),
  });
  assert.equal(decoded.source, 'Offline');
  assert.equal(decoded.notes, 'Bawa SKL menyusul');

  const cfg = sanitizePpdbConfig({
    ppdbOpen: false,
    ppdbFeesByMajor: {
      DKV: {
        paymentNote: 'Bisa cicil 2x',
        items: [
          { label: 'Seragam', amount: 300000, note: '' },
          { label: 'Studio Kit', amount: 150000, note: '' },
        ],
      },
    },
  });
  assert.equal(cfg.ppdbOpen, false);
  const fee = getFeeBreakdownForMajor(cfg, 'DKV');
  assert.equal(fee.totalAmount, 450000);
  assert.equal(normalizeIndonesianPhone('+62 813-9999-0001'), '081399990001');
});
