import express from 'express';
import { realtimeHub } from './modules/realtimeHub.js';
import {
  buildUserCapabilities,
  clearSessionCookie,
  computeAttendanceRiskTier,
  hashPasswordAsync,
  isTeacherAssignedToPair,
  isValidRole,
  normalizeFunctionalRoles,
  normalizeRole,
  normalizeTeachingAssignments,
  requireAuth,
  requireCapability,
  requirePiketAccess,
  requireRole,
  requireStudentReadAccess,
  sanitizeSafeUrl,
  setAuthNoStoreHeaders,
  setSessionCookie,
  signToken,
  validateNewPassword,
  verifyPasswordAsync,
} from './authUtils.js';
import {
  buildSafeAuthUserPrisma,
  ensureMultiRoleSchemaPrisma,
  findUserSafelyPrisma,
  isMissingSchemaError,
  loadTeacherAssignmentsPrisma,
  syncTeacherAssignmentsPrisma,
  syncTeacherHomeroomPrisma,
  USER_SAFE_LEGACY_SELECT,
} from './modules/roleSyncHelpers.js';
import {
  buildMonthDateBounds,
  buildPaginationMeta,
  getAcademicYearDateRange,
  parsePaginationParams,
} from './academicRolloverUtils.js';
import {
  changePasswordSchema,
  userCreateSchema,
  userUpdateSchema,
  validateBody,
} from './validators/schemas.js';
import {
  aggregateStudentAttendanceToday,
  aggregateTeacherAttendanceToday,
  getJakartaDateContext,
} from './modules/dashboardStatsHelpers.js';
import {
  createPpdbChallenge,
  decodePpdbRecord,
  DEFAULT_PPDB_CONFIG,
  encodePpdbNotesWithSource,
  generateUniqueRegNumber,
  getFeeBreakdownForMajor,
  normalizeIndonesianPhone,
  normalizeMajorCode,
  normalizeTrack,
  sanitizePpdbConfig,
  signPpdbPacketToken,
  VALID_PPDB_STATUSES,
  validatePpdbSubmission,
  verifyPpdbPacketToken,
} from './modules/ppdbService.js';
import {
  applyEditorialReviewAction,
  computeEditorialCounts,
  decodeEditorialRecord,
  getEditorialCapabilities,
  isVisibleToInternalUser,
  isVisibleToPublic,
  sortEditorialList,
  toPublicArticleView,
  validateAndPrepareEditorialPayload,
} from './modules/editorialService.js';
import {
  createBridgeRouter,
  fetchAcceptedPpdbFromPortal,
  forwardEditorialDraftToPortal,
  toBridgeAcceptedPpdbDto,
} from './modules/bridgeService.js';
import { MOCK_TIME_SLOTS, MOCK_NEWS } from '../src/services/mockData.js';

const VALID_NON_EMPTY_ATTENDANCE = new Set(['hadir', 'izin', 'sakit', 'alpha']);
const VALID_ATTENDANCE_STATUSES = new Set(['hadir', 'izin', 'sakit', 'alpha', null, '', undefined]);

export function createExtraPrismaRoutes(
  prisma,
  { getActiveTahunAjar, logAudit = async () => {}, invalidateUserSession = () => {}, clearAllSessionCache = () => {}, dispatchAttendanceNotifications = async () => [] } = {}
) {
  const router = express.Router();
  const resolveActiveTahunAjar = getActiveTahunAjar
    || (() => prisma.tahunAjar.findFirst({ where: { isActive: true } }));

  // ==========================================
  // 1. AUTH SESSION & USER CRUD (ADMIN)
  // ==========================================
  router.get('/auth/me', async (req, res) => {
    setAuthNoStoreHeaders(res);
    if (!req.authUser) {
      return res.status(200).json({ success: false, authenticated: false, user: null });
    }
    try {
      const user = await findUserSafelyPrisma(prisma, { id: req.authUser.id });
      if (!user || user.isActive === false) {
        clearSessionCookie(req, res);
        return res.status(200).json({ success: false, authenticated: false, user: null });
      }
      const safeUser = await buildSafeAuthUserPrisma(prisma, user);
      const token = signToken(safeUser, { rememberMe: true });
      setSessionCookie(req, res, token, { rememberMe: true });
      res.json({
        success: true,
        authenticated: true,
        token,
        user: safeUser,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ success: true, message: 'Berhasil keluar dari sesi.' });
  });

  // Self-service password change for any authenticated user (increments tokenVersion to revoke other devices)
  router.post('/auth/change-password', requireAuth, validateBody(changePasswordSchema), async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.validatedBody;
      const user = await findUserSafelyPrisma(prisma, { id: req.authUser.id });
      if (!user) {
        return res.status(404).json({ success: false, error: 'Akun tidak ditemukan.' });
      }
      const { valid: oldValid } = await verifyPasswordAsync(currentPassword, user.password);
      if (!oldValid) {
        return res.status(400).json({ success: false, error: 'Password lama tidak sesuai.' });
      }
      const check = validateNewPassword(newPassword, currentPassword);
      if (!check.valid) {
        return res.status(400).json({ success: false, error: check.error });
      }

      const hashed = await hashPasswordAsync(check.value);
      const nextTv = (Number(user.tokenVersion) || 1) + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: { password: hashed, tokenVersion: nextTv },
      });
      invalidateUserSession(user.id);
      await logAudit(req, {
        action: 'AUTH_CHANGE_PASSWORD',
        target: `${user.name} (@${user.username})`,
        detail: { newTokenVersion: nextTv, otherDevicesRevoked: true },
      });

      const token = signToken({ ...req.authUser, tokenVersion: nextTv }, { rememberMe: true });
      setSessionCookie(req, res, token, { rememberMe: true });
      res.json({
        success: true,
        token,
        message: 'Password berhasil diperbarui! Sesi di perangkat lain otomatis terputus.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/users', requireRole('admin'), async (req, res) => {
    try {
      let users;
      try {
        users = await prisma.user.findMany({
          include: {
            guru: { include: { kelasWali: { select: { id: true, name: true } } } },
            siswa: true,
          },
          orderBy: [{ role: 'asc' }, { name: 'asc' }],
        });
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        await ensureMultiRoleSchemaPrisma(prisma);
        try {
          users = await prisma.user.findMany({
            include: {
              guru: { include: { kelasWali: { select: { id: true, name: true } } } },
              siswa: true,
            },
            orderBy: [{ role: 'asc' }, { name: 'asc' }],
          });
        } catch (retryErr) {
          if (!isMissingSchemaError(retryErr)) throw retryErr;
          users = await prisma.user.findMany({
            select: {
              ...USER_SAFE_LEGACY_SELECT,
              guru: { include: { kelasWali: { select: { id: true, name: true } } } },
              siswa: true,
            },
            orderBy: [{ role: 'asc' }, { name: 'asc' }],
          });
        }
      }

      const teacherIds = [...new Set(users.map(u => u.teacherId).filter(Boolean))];
      const assignmentsByTeacher = new Map();
      await Promise.all(
        teacherIds.map(async (tid) => {
          assignmentsByTeacher.set(tid, await loadTeacherAssignmentsPrisma(prisma, tid));
        })
      );

      res.json(users.map(u => {
        const homeroomClasses = u.guru?.kelasWali || [];
        const teachingAssignments = u.teacherId ? (assignmentsByTeacher.get(u.teacherId) || []) : [];
        const safe = {
          id: u.id,
          username: u.username,
          name: u.name,
          role: normalizeRole(u.role),
          roles: u.roles,
          isPiket: Boolean(u.isPiket),
          isActive: u.isActive !== false,
          tokenVersion: Number(u.tokenVersion) || 1,
          teacherId: u.teacherId || null,
          studentId: u.studentId || null,
          homeroomClasses,
          teachingAssignments,
        };
        const capabilities = buildUserCapabilities(safe, homeroomClasses, teachingAssignments);
        const resolvedRoles = normalizeFunctionalRoles(u.roles).length > 0
          ? normalizeFunctionalRoles(u.roles)
          : (safe.role === 'guru'
              ? [
                  ...(capabilities.canSuperviseClasses ? ['kepsek'] : []),
                  ...(capabilities.canInputPiket ? ['guru_piket'] : []),
                  ...(homeroomClasses.length > 0 ? ['wali_kelas'] : []),
                  ...(capabilities.canTeachSubjects ? ['guru_mapel'] : []),
                ]
              : safe.role === 'kepsek'
                ? ['kepsek']
                : safe.role === 'staff'
                  ? ['guru_piket']
                  : []);
        return {
          ...safe,
          roles: resolvedRoles,
          isPiket: resolvedRoles.includes('guru_piket'),
          teacherName: u.guru?.name || null,
          studentName: u.siswa?.name || null,
          capabilities,
          createdAt: u.createdAt,
        };
      }));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/users', requireRole('admin'), validateBody(userCreateSchema), async (req, res) => {
    try {
      const {
        username,
        password,
        name,
        role,
        roles,
        isPiket,
        isActive,
        teacherId,
        studentId,
        homeroomClassIds,
        teachingAssignments,
      } = req.validatedBody;
      const cleanUsername = String(username).trim();
      const cleanName = String(name).trim();
      const existing = await findUserSafelyPrisma(prisma, { username: cleanUsername });
      if (existing) {
        return res.status(400).json({ success: false, error: `Username "${cleanUsername}" sudah digunakan.` });
      }

      const supportsTeacherLink = role === 'guru' || role === 'kepsek' || role === 'staff';
      const cleanTeacherId = supportsTeacherLink && teacherId ? String(teacherId).trim() : null;
      const cleanStudentId = role === 'wali_murid' && studentId ? String(studentId).trim() : null;

      let cleanRoles = [];
      if (role === 'guru' || role === 'kepsek' || role === 'staff') {
        cleanRoles = Array.isArray(roles)
          ? normalizeFunctionalRoles(roles)
          : (role === 'kepsek'
              ? ['kepsek']
              : role === 'staff'
                ? ['guru_piket']
                : ['guru_mapel', ...(isPiket ? ['guru_piket'] : [])]);
      }

      if (cleanRoles.includes('wali_kelas') && !cleanTeacherId) {
        return res.status(400).json({ success: false, error: 'Role Wali Kelas wajib dihubungkan dengan Data Guru.' });
      }
      if (cleanRoles.includes('guru_mapel') && Array.isArray(teachingAssignments) && teachingAssignments.length > 0 && !cleanTeacherId) {
        return res.status(400).json({ success: false, error: 'Penugasan Mapel & Kelas wajib dihubungkan dengan Data Guru.' });
      }
      if (cleanTeacherId) {
        const guruExists = await prisma.guru.findUnique({ where: { id: cleanTeacherId }, select: { id: true } });
        if (!guruExists) return res.status(400).json({ success: false, error: 'Data guru yang dipilih tidak ditemukan.' });
      }
      if (cleanStudentId) {
        const siswaExists = await prisma.siswa.findUnique({ where: { id: cleanStudentId }, select: { id: true } });
        if (!siswaExists) return res.status(400).json({ success: false, error: 'Data siswa yang dipilih tidak ditemukan.' });
      }

      const hashedPassword = await hashPasswordAsync(password);
      const nextIsPiket = cleanRoles.includes('guru_piket') || (role === 'guru' && Boolean(isPiket));

      let created;
      try {
        created = await prisma.user.create({
          data: {
            username: cleanUsername,
            password: hashedPassword,
            name: cleanName,
            role,
            roles: cleanRoles,
            isPiket: nextIsPiket,
            isActive: isActive !== false,
            tokenVersion: 1,
            teacherId: cleanTeacherId,
            studentId: cleanStudentId,
          },
        });
      } catch (err) {
        if (isMissingSchemaError(err)) {
          await ensureMultiRoleSchemaPrisma(prisma);
          created = await prisma.user.create({
            data: {
              username: cleanUsername,
              password: hashedPassword,
              name: cleanName,
              role,
              roles: cleanRoles,
              isPiket: nextIsPiket,
              isActive: isActive !== false,
              tokenVersion: 1,
              teacherId: cleanTeacherId,
              studentId: cleanStudentId,
            },
          });
        } else {
          throw err;
        }
      }

      if (cleanTeacherId) {
        if (cleanRoles.includes('wali_kelas') && Array.isArray(homeroomClassIds)) {
          await syncTeacherHomeroomPrisma(prisma, {
            teacherId: cleanTeacherId,
            wantsWaliRole: true,
            homeroomClassIds,
          });
          clearAllSessionCache();
        }
        if (Array.isArray(teachingAssignments)) {
          await syncTeacherAssignmentsPrisma(prisma, {
            teacherId: cleanTeacherId,
            teachingAssignments,
          });
        }
      }

      const safeUser = await buildSafeAuthUserPrisma(prisma, created);
      await logAudit(req, {
        action: 'USER_CREATE',
        target: `${created.name} (@${created.username})`,
        detail: {
          role: created.role,
          roles: safeUser.roles,
          homeroomClasses: safeUser.homeroomClasses.map(c => c.name),
          teachingAssignmentsCount: safeUser.teachingAssignments.length,
        },
      });

      res.json({
        success: true,
        data: safeUser,
        message: 'Akun pengguna berhasil dibuat.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/users/:id', requireRole('admin'), validateBody(userUpdateSchema), async (req, res) => {
    try {
      const { id } = req.params;
      const {
        name,
        role,
        roles,
        isPiket,
        isActive,
        password,
        teacherId,
        studentId,
        homeroomClassIds,
        teachingAssignments,
      } = req.validatedBody;
      const existing = await findUserSafelyPrisma(prisma, { id });
      if (!existing) return res.status(404).json({ success: false, error: 'Akun tidak ditemukan.' });
      if (id === req.authUser.id && isActive === false) {
        return res.status(400).json({ success: false, error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      }

      const nextRole = role !== undefined ? role : normalizeRole(existing.role);
      const nextActive = isActive !== undefined ? Boolean(isActive) : existing.isActive !== false;
      const supportsTeacherLink = nextRole === 'guru' || nextRole === 'kepsek' || nextRole === 'staff';
      const nextTeacherId = supportsTeacherLink
        ? (teacherId !== undefined ? (teacherId ? String(teacherId).trim() : null) : existing.teacherId)
        : null;
      const nextStudentId = nextRole === 'wali_murid'
        ? (studentId !== undefined ? (studentId ? String(studentId).trim() : null) : existing.studentId)
        : null;

      let nextRoles = normalizeFunctionalRoles(existing.roles);
      if (roles !== undefined) {
        nextRoles = supportsTeacherLink ? normalizeFunctionalRoles(roles) : [];
      } else if (role !== undefined && !supportsTeacherLink) {
        nextRoles = [];
      } else if (isPiket !== undefined && nextRole === 'guru') {
        const set = new Set(nextRoles);
        if (isPiket) set.add('guru_piket');
        else set.delete('guru_piket');
        nextRoles = [...set];
      }

      if (nextRoles.includes('wali_kelas') && !nextTeacherId) {
        return res.status(400).json({ success: false, error: 'Role Wali Kelas wajib dihubungkan dengan Data Guru.' });
      }
      if (nextRoles.includes('guru_mapel') && Array.isArray(teachingAssignments) && teachingAssignments.length > 0 && !nextTeacherId) {
        return res.status(400).json({ success: false, error: 'Penugasan Mapel & Kelas wajib dihubungkan dengan Data Guru.' });
      }
      if (nextTeacherId) {
        const guruExists = await prisma.guru.findUnique({ where: { id: nextTeacherId }, select: { id: true } });
        if (!guruExists) return res.status(400).json({ success: false, error: 'Data guru yang dipilih tidak ditemukan.' });
      }
      if (nextStudentId) {
        const siswaExists = await prisma.siswa.findUnique({ where: { id: nextStudentId }, select: { id: true } });
        if (!siswaExists) return res.status(400).json({ success: false, error: 'Data siswa yang dipilih tidak ditemukan.' });
      }

      const updateData = {};
      if (name && String(name).trim()) updateData.name = String(name).trim();
      if (role !== undefined) updateData.role = nextRole;
      if (roles !== undefined || role !== undefined || isPiket !== undefined) {
        updateData.roles = nextRoles;
        updateData.isPiket = nextRoles.includes('guru_piket');
      }
      if (isActive !== undefined) updateData.isActive = nextActive;
      let passwordReset = false;
      if (password && String(password).trim()) {
        updateData.password = await hashPasswordAsync(password);
        passwordReset = true;
      }
      const shouldRevoke = passwordReset || nextRole !== normalizeRole(existing.role) || nextActive === false;
      if (shouldRevoke) {
        updateData.tokenVersion = (Number(existing.tokenVersion) || 1) + 1;
      }
      if (teacherId !== undefined || role !== undefined) {
        updateData.teacherId = nextTeacherId;
      }
      if (studentId !== undefined || role !== undefined) {
        updateData.studentId = nextStudentId;
      }

      let updated;
      try {
        updated = await prisma.user.update({ where: { id }, data: updateData });
      } catch (err) {
        if (isMissingSchemaError(err)) {
          await ensureMultiRoleSchemaPrisma(prisma);
          updated = await prisma.user.update({ where: { id }, data: updateData });
        } else {
          throw err;
        }
      }

      // Sync homeroom classes (Admin-only single source of truth on Kelas.teacherId)
      if (roles !== undefined || homeroomClassIds !== undefined) {
        const targetTeacherForHomeroom = nextTeacherId || existing.teacherId;
        if (targetTeacherForHomeroom) {
          const wantsWali = nextRoles.includes('wali_kelas') && Boolean(nextTeacherId);
          await syncTeacherHomeroomPrisma(prisma, {
            teacherId: targetTeacherForHomeroom,
            wantsWaliRole: wantsWali,
            homeroomClassIds: wantsWali ? homeroomClassIds : [],
          });
          clearAllSessionCache();
        }
      }

      // Sync teaching assignments (Mapel + Kelas pairs)
      if (nextTeacherId && Array.isArray(teachingAssignments)) {
        await syncTeacherAssignmentsPrisma(prisma, {
          teacherId: nextTeacherId,
          teachingAssignments,
        });
      }

      invalidateUserSession(id);
      if (shouldRevoke) {
        realtimeHub.disconnectUser(id);
      } else {
        realtimeHub.publish({
          type: 'user:roles_updated',
          userId: id,
          roles: nextRoles,
        });
      }

      const safeUser = await buildSafeAuthUserPrisma(prisma, updated);
      await logAudit(req, {
        action: passwordReset ? 'USER_PASSWORD_RESET' : nextActive === false ? 'USER_DEACTIVATE' : 'USER_UPDATE',
        target: `${updated.name} (@${updated.username})`,
        detail: {
          passwordReset,
          isActive: nextActive,
          roles: safeUser.roles,
          homeroomClasses: safeUser.homeroomClasses.map(c => c.name),
          teachingAssignmentsCount: safeUser.teachingAssignments.length,
          sessionsRevoked: shouldRevoke,
        },
      });

      res.json({
        success: true,
        data: safeUser,
        message: shouldRevoke
          ? 'Akun diperbarui & sesi perangkat lama otomatis diputus.'
          : 'Akun, peran, dan penugasan berhasil diperbarui.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/users/:id', requireRole('admin'), async (req, res) => {
    try {
      const { id } = req.params;
      if (id === req.authUser.id) {
        return res.status(400).json({ success: false, error: 'Anda tidak dapat menghapus akun yang sedang aktif digunakan.' });
      }
      const existing = await findUserSafelyPrisma(prisma, { id });
      await prisma.user.delete({ where: { id } });
      invalidateUserSession(id);
      if (existing) {
        await logAudit(req, {
          action: 'USER_DELETE',
          target: `${existing.name} (@${existing.username})`,
          detail: { role: existing.role },
        });
      }
      res.json({ success: true, message: 'Akun pengguna berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 2. MASTER SESI WAKTU
  // ==========================================
  router.get('/master-sesi', async (req, res) => {
    try {
      let slots = await prisma.masterSesi.findMany({ orderBy: { order: 'asc' } });
      if (slots.length === 0) {
        for (let i = 0; i < MOCK_TIME_SLOTS.length; i++) {
          const s = MOCK_TIME_SLOTS[i];
          await prisma.masterSesi.create({
            data: {
              order: i,
              jamKe: s.jamKe ?? null,
              type: s.type || 'pelajaran',
              start: s.start,
              end: s.end,
              name: s.name || null,
            },
          }).catch(() => null);
        }
        slots = await prisma.masterSesi.findMany({ orderBy: { order: 'asc' } });
      }
      res.json(slots);
    } catch {
      res.json(MOCK_TIME_SLOTS);
    }
  });

  router.put('/master-sesi', requireRole('admin'), async (req, res) => {
    try {
      const { slots } = req.body || {};
      const list = Array.isArray(slots) ? slots : (Array.isArray(req.body) ? req.body : null);
      if (!list) return res.status(400).json({ success: false, error: 'Format sesi tidak valid.' });

      await prisma.$transaction([
        prisma.masterSesi.deleteMany({}),
        ...list.map((s, idx) =>
          prisma.masterSesi.create({
            data: {
              order: idx,
              jamKe: s.jamKe ? Number(s.jamKe) : null,
              type: s.type === 'istirahat' ? 'istirahat' : 'pelajaran',
              start: String(s.start || '07:00'),
              end: String(s.end || '07:45'),
              name: s.name ? String(s.name).trim() : null,
            },
          })
        ),
      ]);
      const updated = await prisma.masterSesi.findMany({ orderBy: { order: 'asc' } });
      res.json({ success: true, data: updated, message: 'Master Sesi Waktu berhasil diperbarui.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 3. KALENDER AKADEMIK
  // ==========================================
  router.get('/kalender', async (req, res) => {
    try {
      const { date } = req.query;
      const where = date ? { tanggal: new Date(`${date}T00:00:00.000Z`) } : {};
      const items = await prisma.kalenderAkademik.findMany({ where, orderBy: { tanggal: 'desc' } });
      res.json(items.map(e => ({
        id: e.id,
        tanggal: e.tanggal.toISOString().split('T')[0],
        tipe: e.tipe,
        judul: e.judul,
        keterangan: e.keterangan || '',
        jamMulai: e.jamMulai,
        jamSelesai: e.jamSelesai,
        isFullDay: e.isFullDay,
      })));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/kalender', requireRole('admin'), async (req, res) => {
    try {
      const { tanggal, tipe, judul, keterangan, jamMulai, jamSelesai, isFullDay } = req.body || {};
      if (!tanggal || !judul) return res.status(400).json({ success: false, error: 'Tanggal dan judul wajib diisi.' });
      const created = await prisma.kalenderAkademik.create({
        data: {
          tanggal: new Date(`${tanggal}T00:00:00.000Z`),
          tipe: tipe || 'acara',
          judul: String(judul).trim(),
          keterangan: keterangan ? String(keterangan).trim() : null,
          isFullDay: isFullDay !== false,
          jamMulai: isFullDay !== false ? null : (jamMulai ? Number(jamMulai) : null),
          jamSelesai: isFullDay !== false ? null : (jamSelesai ? Number(jamSelesai) : null),
        },
      });
      res.json({
        success: true,
        data: { ...created, tanggal: created.tanggal.toISOString().split('T')[0] },
        message: 'Agenda kalender berhasil ditambahkan.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/kalender/:id', requireRole('admin'), async (req, res) => {
    try {
      await prisma.kalenderAkademik.delete({ where: { id: req.params.id } });
      res.json({ success: true, message: 'Agenda kalender berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 4. JADWAL PELAJARAN (+ MATRIX)
  // ==========================================
  router.get('/jadwal', async (req, res) => {
    try {
      const { day, kelas, teacherId } = req.query;
      const where = {};
      if (day) where.day = day;
      if (kelas) where.className = kelas;
      if (teacherId) where.teacherId = teacherId;

      const items = await prisma.jadwal.findMany({
        where,
        include: { subject: true, teacher: true },
        orderBy: [{ day: 'asc' }, { jamKe: 'asc' }],
      });

      res.json(items.map(j => ({
        id: j.id,
        day: j.day,
        time: j.time,
        jamKe: j.jamKe,
        subjectId: j.subjectId,
        subject: j.subject?.nama || '-',
        teacherId: j.teacherId,
        teacher: j.teacher?.name || '-',
        class: j.className,
        room: j.room || '-',
      })));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/jadwal', requireRole('admin'), async (req, res) => {
    try {
      const { day, time, jamKe, subjectId, teacherId, class: className, room } = req.body || {};
      if (!day || !subjectId || !teacherId || !className) {
        return res.status(400).json({ success: false, error: 'Hari, kelas, mapel, dan guru wajib diisi.' });
      }
      const [activeTa, kelasRow] = await Promise.all([
        resolveActiveTahunAjar(),
        prisma.kelas.findUnique({ where: { name: className }, select: { id: true } }),
      ]);
      const created = await prisma.jadwal.create({
        data: {
          day,
          time: time || `Jam ${jamKe || 1}`,
          jamKe: jamKe ? Number(jamKe) : null,
          subjectId,
          teacherId,
          kelasId: kelasRow?.id || null,
          className,
          room: room || '-',
          tahunAjarId: activeTa?.id || null,
        },
        include: { subject: true, teacher: true },
      });
      res.json({
        success: true,
        data: {
          id: created.id,
          day: created.day,
          time: created.time,
          jamKe: created.jamKe,
          subjectId: created.subjectId,
          subject: created.subject?.nama || '-',
          teacherId: created.teacherId,
          teacher: created.teacher?.name || '-',
          kelasId: created.kelasId || null,
          class: created.className,
          room: created.room || '-',
        },
        message: 'Jadwal berhasil ditambahkan.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/jadwal/matrix', requireRole('admin'), async (req, res) => {
    try {
      const { day, records } = req.body || {};
      if (!day || !Array.isArray(records)) {
        return res.status(400).json({ success: false, error: 'Parameter day dan records wajib diisi.' });
      }
      const [activeTa, allClasses] = await Promise.all([
        resolveActiveTahunAjar(),
        prisma.kelas.findMany({ select: { id: true, name: true } }),
      ]);
      const classIdByName = new Map(allClasses.map(c => [c.name, c.id]));
      const classesToUpdate = [...new Set(records.map(r => r.class).filter(Boolean))];
      const validRecords = records.filter(r => r.subjectId && r.teacherId && r.class);

      await prisma.$transaction([
        classesToUpdate.length > 0
          ? prisma.jadwal.deleteMany({ where: { day, className: { in: classesToUpdate } } })
          : prisma.jadwal.deleteMany({ where: { day } }),
        ...validRecords.map(r =>
          prisma.jadwal.create({
            data: {
              day,
              jamKe: r.jamKe ? Number(r.jamKe) : 1,
              time: r.time || `Jam ${r.jamKe || 1}`,
              subjectId: r.subjectId,
              teacherId: r.teacherId,
              kelasId: classIdByName.get(r.class) || null,
              className: r.class,
              room: r.room || '-',
              tahunAjarId: activeTa?.id || null,
            },
          })
        ),
      ]);
      res.json({ success: true, message: 'Matriks jadwal berhasil disimpan.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/jadwal/:id', requireRole('admin'), async (req, res) => {
    try {
      await prisma.jadwal.delete({ where: { id: req.params.id } });
      res.json({ success: true, message: 'Jadwal berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 5. ABSENSI PIKET SISWA (PAGI & SORE) + DETAIL PER SISWA + MONITORING WALI
  // ==========================================
  router.get('/absensi', requireAuth, async (req, res) => {
    try {
      const { kelas, date, month, studentId, tahunAjarId } = req.query;
      const { isPaginated, page, limit, skip } = parsePaginationParams(req.query, { defaultLimit: 50, maxLimit: 200 });
      const where = {};
      const andClauses = [];

      const useExplicitYear = Boolean(tahunAjarId && tahunAjarId !== 'all');
      const targetYear = useExplicitYear
        ? await prisma.tahunAjar.findUnique({ where: { id: String(tahunAjarId) } })
        : null;

      if (req.authUser.role === 'wali_murid') {
        where.studentId = req.authUser.studentId || '__no_linked_student__';
      } else {
        if (studentId) where.studentId = String(studentId);
        if (kelas && kelas !== 'Semua') {
          const riwayatYearScope = useExplicitYear
            ? { tahunAjarId: String(tahunAjarId) }
            : { tahunAjar: { isActive: true } };
          andClauses.push({
            OR: [
              { kelas: { name: String(kelas) } },
              { student: { riwayatKelas: { some: { kelas: { name: String(kelas) }, ...riwayatYearScope } } } },
            ],
          });
        }
      }

      if (useExplicitYear) {
        const range = getAcademicYearDateRange(targetYear);
        if (range) {
          andClauses.push({
            OR: [
              { tahunAjarId: String(tahunAjarId) },
              { tahunAjarId: null, date: { gte: range.startDate, lte: range.endDate } },
            ],
          });
        } else {
          where.tahunAjarId = String(tahunAjarId);
        }
      }

      if (date) {
        where.date = new Date(`${String(date).split('T')[0]}T00:00:00.000Z`);
      } else if (month && month !== 'all') {
        const bounds = buildMonthDateBounds(month);
        if (bounds) where.date = { gte: bounds.start, lt: bounds.end };
      }

      if (andClauses.length > 0) where.AND = andClauses;

      const selectFields = {
        id: true,
        studentId: true,
        kelasId: true,
        tahunAjarId: true,
        date: true,
        statusPagi: true,
        statusSore: true,
        recordedByUserId: true,
        recordedByGuruId: true,
        updatedAt: true,
        kelas: { select: { id: true, name: true } },
        recordedByUser: { select: { id: true, name: true } },
        recordedByGuru: { select: { id: true, name: true } },
        student: {
          select: {
            name: true,
            riwayatKelas: {
              select: {
                kelasId: true,
                kelas: { select: { name: true } },
              },
              where: useExplicitYear ? { tahunAjarId: String(tahunAjarId) } : { tahunAjar: { isActive: true } },
              take: 1,
            },
          },
        },
      };

      const formatRow = (a) => ({
        id: a.id,
        studentId: a.studentId,
        studentName: a.student?.name || '-',
        kelasId: a.kelasId || a.student?.riwayatKelas?.[0]?.kelasId || null,
        class: a.kelas?.name || a.student?.riwayatKelas?.[0]?.kelas?.name || kelas || '-',
        tahunAjarId: a.tahunAjarId || null,
        date: a.date.toISOString().split('T')[0],
        statusPagi: a.statusPagi,
        statusSore: a.statusSore,
        recordedByUserId: a.recordedByUserId || null,
        recordedByGuruId: a.recordedByGuruId || null,
        recordedByName: a.recordedByGuru?.name || a.recordedByUser?.name || null,
        updatedAt: a.updatedAt ? a.updatedAt.toISOString() : null,
      });

      if (isPaginated) {
        const [total, items] = await Promise.all([
          prisma.absensi.count({ where }),
          prisma.absensi.findMany({
            where,
            select: selectFields,
            orderBy: { date: 'desc' },
            skip,
            take: limit,
          }),
        ]);
        return res.json({
          success: true,
          items: items.map(formatRow),
          pagination: buildPaginationMeta(total, page, limit),
        });
      }

      const isUnbounded = !date && !month && !studentId;
      const items = await prisma.absensi.findMany({
        where,
        select: selectFields,
        orderBy: { date: 'desc' },
        ...(isUnbounded ? { take: 2500 } : {}),
      });

      res.json(items.map(formatRow));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // DB-Aggregated Annual / Semester / Monthly Piket Attendance Summary (Prisma groupBy + Pagination)
  router.get('/absensi/summary', requireRole('admin', 'guru', 'staff', 'kepsek'), async (req, res) => {
    try {
      const { tahunAjarId, kelas, month, sesi = 'pagi', search = '' } = req.query;
      const { page, limit, skip } = parsePaginationParams(
        { ...req.query, paginated: 'true' },
        { defaultLimit: 25, maxLimit: 200 }
      );
      const statusField = sesi === 'sore' ? 'statusSore' : 'statusPagi';

      const targetYear = tahunAjarId && tahunAjarId !== 'all'
        ? await prisma.tahunAjar.findUnique({ where: { id: String(tahunAjarId) } })
        : (tahunAjarId === 'all' ? null : await resolveActiveTahunAjar());

      // 1. Paginate matching students at DB level
      const studentWhere = {};
      const riwayatScope = targetYear ? { tahunAjarId: targetYear.id } : { tahunAjar: { isActive: true } };
      if (kelas && kelas !== 'Semua') {
        studentWhere.riwayatKelas = { some: { ...riwayatScope, kelas: { name: String(kelas) } } };
      } else if (targetYear) {
        studentWhere.riwayatKelas = { some: riwayatScope };
      }
      const cleanSearch = String(search || '').trim();
      if (cleanSearch) {
        studentWhere.OR = [
          { name: { contains: cleanSearch, mode: 'insensitive' } },
          { nomor: { contains: cleanSearch, mode: 'insensitive' } },
        ];
      }

      // 2. Build Attendance where scope (for totals & groupBy)
      const attWhere = {};
      const attAnd = [];
      if (kelas && kelas !== 'Semua') {
        attAnd.push({
          OR: [
            { kelas: { name: String(kelas) } },
            { student: { riwayatKelas: { some: { ...riwayatScope, kelas: { name: String(kelas) } } } } },
          ],
        });
      }
      if (targetYear) {
        const range = getAcademicYearDateRange(targetYear);
        if (range) {
          attAnd.push({
            OR: [
              { tahunAjarId: targetYear.id },
              { tahunAjarId: null, date: { gte: range.startDate, lte: range.endDate } },
            ],
          });
        } else {
          attWhere.tahunAjarId = targetYear.id;
        }
      }
      if (month && month !== 'all') {
        const bounds = buildMonthDateBounds(month);
        if (bounds) attWhere.date = { gte: bounds.start, lt: bounds.end };
      }
      if (attAnd.length > 0) attWhere.AND = attAnd;

      const [totalStudents, pageStudents, overallStatusGroups, totalBolos, dateGroups] = await Promise.all([
        prisma.siswa.count({ where: studentWhere }),
        prisma.siswa.findMany({
          where: studentWhere,
          select: {
            id: true,
            name: true,
            nomor: true,
            riwayatKelas: {
              where: riwayatScope,
              select: { kelas: { select: { name: true } } },
              take: 1,
            },
          },
          orderBy: { name: 'asc' },
          skip,
          take: limit,
        }),
        prisma.absensi.groupBy({
          by: [statusField],
          where: attWhere,
          _count: { _all: true },
        }),
        prisma.absensi.count({
          where: { ...attWhere, statusPagi: 'hadir', statusSore: 'alpha' },
        }),
        prisma.absensi.groupBy({
          by: ['date', statusField],
          where: attWhere,
          _count: { _all: true },
        }),
      ]);

      // Aggregate per-student stats strictly for the current page of students
      const pageStudentIds = pageStudents.map(s => s.id);
      const [perStudentGroups, perStudentBolos] = pageStudentIds.length > 0
        ? await Promise.all([
            prisma.absensi.groupBy({
              by: ['studentId', statusField],
              where: { ...attWhere, studentId: { in: pageStudentIds } },
              _count: { _all: true },
            }),
            prisma.absensi.groupBy({
              by: ['studentId'],
              where: { ...attWhere, studentId: { in: pageStudentIds }, statusPagi: 'hadir', statusSore: 'alpha' },
              _count: { _all: true },
            }),
          ])
        : [[], []];

      const totals = { hadir: 0, izin: 0, sakit: 0, alpha: 0, bolos: totalBolos, totalRecords: 0, attendanceRate: 0 };
      for (const grp of overallStatusGroups) {
        const st = grp[statusField];
        if (st && totals[st] !== undefined) {
          totals[st] += grp._count._all;
          totals.totalRecords += grp._count._all;
        }
      }
      totals.attendanceRate = totals.totalRecords > 0 ? Math.round((totals.hadir / totals.totalRecords) * 100) : 0;

      // Bucket dateGroups by YYYY-MM for monthlyTrend
      const monthlyMap = new Map();
      for (const dg of dateGroups) {
        const mKey = dg.date.toISOString().slice(0, 7);
        const st = dg[statusField];
        if (!monthlyMap.has(mKey)) {
          monthlyMap.set(mKey, { month: mKey, hadir: 0, izin: 0, sakit: 0, alpha: 0, total: 0 });
        }
        const bucket = monthlyMap.get(mKey);
        if (st && bucket[st] !== undefined) {
          bucket[st] += dg._count._all;
          bucket.total += dg._count._all;
        }
      }
      const monthlyTrend = Array.from(monthlyMap.values())
        .sort((a, b) => a.month.localeCompare(b.month))
        .map(m => ({ ...m, attendanceRate: m.total > 0 ? Math.round((m.hadir / m.total) * 100) : 0 }));

      const bolosByStudent = new Map(perStudentBolos.map(b => [b.studentId, b._count._all]));
      const statsByStudent = new Map();
      for (const g of perStudentGroups) {
        if (!statsByStudent.has(g.studentId)) {
          statsByStudent.set(g.studentId, { hadir: 0, izin: 0, sakit: 0, alpha: 0 });
        }
        const st = g[statusField];
        if (st && statsByStudent.get(g.studentId)[st] !== undefined) {
          statsByStudent.get(g.studentId)[st] += g._count._all;
        }
      }

      const items = pageStudents.map(st => {
        const counts = statsByStudent.get(st.id) || { hadir: 0, izin: 0, sakit: 0, alpha: 0 };
        const totalRec = counts.hadir + counts.izin + counts.sakit + counts.alpha;
        return {
          studentId: st.id,
          studentName: st.name,
          nis: st.nomor || '-',
          class: st.riwayatKelas?.[0]?.kelas?.name || kelas || '-',
          ...counts,
          bolos: bolosByStudent.get(st.id) || 0,
          totalRecords: totalRec,
          attendanceRate: totalRec > 0 ? Math.round((counts.hadir / totalRec) * 100) : 0,
        };
      });

      res.json({
        success: true,
        tahunAjar: targetYear
          ? { id: targetYear.id, nama: targetYear.nama, semester: targetYear.semester }
          : null,
        kelas: kelas || 'Semua',
        month: month || 'all',
        sesi: sesi === 'sore' ? 'sore' : 'pagi',
        totals,
        monthlyTrend,
        items,
        pagination: buildPaginationMeta(totalStudents, page, limit),
      });
    } catch (err) {
      console.error('GET /api/absensi/summary error:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Concurrency-safe, session-scoped Piket attendance batch upsert (Piket/Staff/Admin only)
  router.post('/absensi', requirePiketAccess, async (req, res) => {
    try {
      const { records, session, force } = req.body || {};
      if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ success: false, error: 'Data absensi kosong.' });
      }
      const cleanSession = session === 'pagi' || session === 'sore' ? session : null;
      const requestedStudentIds = [...new Set(records.map(r => r?.studentId).filter(Boolean))];
      const [activeTa, validStudents, validRecorderGuru] = await Promise.all([
        resolveActiveTahunAjar(),
        requestedStudentIds.length > 0
          ? prisma.siswa.findMany({
              where: { id: { in: requestedStudentIds } },
              select: {
                id: true,
                riwayatKelas: {
                  where: { tahunAjar: { isActive: true } },
                  select: { kelasId: true, kelas: { select: { name: true } } },
                  take: 1,
                },
              },
            })
          : [],
        req.authUser?.teacherId
          ? prisma.guru.findUnique({ where: { id: req.authUser.teacherId }, select: { id: true } })
          : null,
      ]);

      const studentClassMap = new Map(
        validStudents.map(s => [s.id, s.riwayatKelas?.[0]?.kelasId || null])
      );
      const studentClassNameMap = new Map(
        validStudents.map(s => [s.id, s.riwayatKelas?.[0]?.kelas?.name || null])
      );
      const recordedByUserId = req.authUser?.id || null;
      const recordedByGuruId = validRecorderGuru?.id || null;

      // Normalize valid input rows once before entering transaction
      const normalizedRecords = [];
      const uniqueStudentIdSet = new Set();
      const uniqueDateMap = new Map();

      for (const rec of records) {
        if (!rec?.studentId || !rec?.date || !studentClassMap.has(rec.studentId)) continue;
        if (!VALID_ATTENDANCE_STATUSES.has(rec.statusPagi) || !VALID_ATTENDANCE_STATUSES.has(rec.statusSore)) {
          continue;
        }
        const dateStr = String(rec.date).split('T')[0];
        const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
        if (Number.isNaN(targetDate.getTime())) continue;
        uniqueStudentIdSet.add(rec.studentId);
        uniqueDateMap.set(dateStr, targetDate);
        normalizedRecords.push({ rec, dateStr, targetDate });
      }

      if (normalizedRecords.length === 0) {
        return res.status(400).json({ success: false, error: 'Tidak ada data siswa atau status absensi yang valid.' });
      }

      const uniqueStudentIds = [...uniqueStudentIdSet];
      const uniqueDates = [...uniqueDateMap.values()];

      const result = await prisma.$transaction(async (tx) => {
        // 1 single batch query instead of N individual findUnique queries
        const existingRows = await tx.absensi.findMany({
          where: {
            studentId: { in: uniqueStudentIds },
            date: { in: uniqueDates },
          },
          select: {
            id: true,
            studentId: true,
            date: true,
            statusPagi: true,
            statusSore: true,
            updatedAt: true,
          },
        });

        const existingMap = new Map(
          existingRows.map(row => [`${row.studentId}_${row.date.toISOString().split('T')[0]}`, row])
        );

        const conflicts = [];
        const toCreate = [];
        const toUpdate = [];
        const affectedKeys = new Set();

        for (const { rec, dateStr, targetDate } of normalizedRecords) {
          const key = `${rec.studentId}_${dateStr}`;
          const existing = existingMap.get(key) || null;
          const resolvedKelasId = studentClassMap.get(rec.studentId) || null;

          // Optimistic concurrency check: detect same-session overwrite by another teacher
          if (!force && existing && rec.expectedUpdatedAt) {
            const existingMs = existing.updatedAt ? existing.updatedAt.getTime() : 0;
            const expectedMs = new Date(rec.expectedUpdatedAt).getTime();
            if (!Number.isNaN(expectedMs) && existingMs > expectedMs) {
              const sameSessionConflict =
                cleanSession === 'pagi'
                  ? (rec.expectedStatusPagi !== undefined
                      ? (existing.statusPagi || null) !== (rec.expectedStatusPagi || null)
                      : Boolean(existing.statusPagi))
                  : cleanSession === 'sore'
                    ? (rec.expectedStatusSore !== undefined
                        ? (existing.statusSore || null) !== (rec.expectedStatusSore || null)
                        : Boolean(existing.statusSore))
                    : true;

              if (sameSessionConflict) {
                conflicts.push({
                  studentId: rec.studentId,
                  studentName: rec.studentName || rec.studentId,
                  date: dateStr,
                  serverStatusPagi: existing.statusPagi,
                  serverStatusSore: existing.statusSore,
                  serverUpdatedAt: existing.updatedAt?.toISOString() || null,
                });
                continue;
              }
            }
          }

          // Non-destructive partial session merge: Pagi never wipes Sore, Sore never wipes Pagi
          const updateData = {};
          const nextPagi = VALID_NON_EMPTY_ATTENDANCE.has(rec.statusPagi) ? rec.statusPagi : null;
          const nextSore = VALID_NON_EMPTY_ATTENDANCE.has(rec.statusSore) ? rec.statusSore : null;

          if (cleanSession === 'pagi') {
            if (nextPagi || rec.allowClear) updateData.statusPagi = nextPagi;
          } else if (cleanSession === 'sore') {
            if (nextSore || rec.allowClear) updateData.statusSore = nextSore;
          } else {
            if (nextPagi || rec.allowClear) updateData.statusPagi = nextPagi;
            if (nextSore || rec.allowClear) updateData.statusSore = nextSore;
          }

          if (Object.keys(updateData).length === 0) continue;

          if (resolvedKelasId) updateData.kelasId = resolvedKelasId;
          if (recordedByUserId) updateData.recordedByUserId = recordedByUserId;
          if (recordedByGuruId) updateData.recordedByGuruId = recordedByGuruId;

          affectedKeys.add(key);

          if (existing) {
            toUpdate.push({ id: existing.id, updateData });
          } else {
            toCreate.push({
              studentId: rec.studentId,
              kelasId: resolvedKelasId,
              tahunAjarId: activeTa?.id || null,
              recordedByUserId,
              recordedByGuruId,
              date: targetDate,
              statusPagi: cleanSession === 'sore' ? null : nextPagi,
              statusSore: cleanSession === 'pagi' ? null : nextSore,
            });
          }
        }

        if (conflicts.length > 0) {
          return { conflict: true, conflicts };
        }

        if (toCreate.length > 0) {
          await tx.absensi.createMany({ data: toCreate, skipDuplicates: true });
        }

        // Batch existing-row updates in parallel chunks of 20
        const CHUNK_SIZE = 20;
        for (let i = 0; i < toUpdate.length; i += CHUNK_SIZE) {
          const chunk = toUpdate.slice(i, i + CHUNK_SIZE);
          await Promise.all(
            chunk.map(item =>
              tx.absensi.update({
                where: { id: item.id },
                data: item.updateData,
              })
            )
          );
        }

        if (affectedKeys.size === 0) {
          return { conflict: false, saved: [] };
        }

        const refreshed = await tx.absensi.findMany({
          where: {
            studentId: { in: uniqueStudentIds },
            date: { in: uniqueDates },
          },
          select: {
            id: true,
            studentId: true,
            kelasId: true,
            date: true,
            statusPagi: true,
            statusSore: true,
            recordedByUserId: true,
            recordedByGuruId: true,
            updatedAt: true,
          },
        });

        const saved = refreshed
          .filter(row => affectedKeys.has(`${row.studentId}_${row.date.toISOString().split('T')[0]}`))
          .map(row => ({
            id: row.id,
            studentId: row.studentId,
            kelasId: row.kelasId || null,
            date: row.date.toISOString().split('T')[0],
            statusPagi: row.statusPagi,
            statusSore: row.statusSore,
            recordedByUserId: row.recordedByUserId || null,
            recordedByGuruId: row.recordedByGuruId || null,
            updatedAt: row.updatedAt?.toISOString() || null,
          }));

        return { conflict: false, saved };
      }, { timeout: 15000 });

      if (result.conflict) {
        return res.status(409).json({
          success: false,
          conflict: true,
          error: 'Data absensi sesi ini baru saja diperbarui oleh petugas lain. Muat ulang data terbaru sebelum menyimpan.',
          conflicts: result.conflicts,
        });
      }

      if (result.saved.length === 0) {
        return res.status(400).json({ success: false, error: 'Tidak ada data siswa atau status absensi yang valid.' });
      }

      const todayJakarta = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
      const backdatedDates = [...new Set(result.saved.map(s => s.date).filter(d => d && d < todayJakarta))];
      if (backdatedDates.length > 0) {
        logAudit(req, {
          action: 'ATTENDANCE_BACKDATED_EDIT',
          target: `Tanggal ${backdatedDates.join(', ')}`,
          detail: { session: cleanSession || 'both', savedCount: result.saved.length },
        });
      }

      const affectedClassNames = [...new Set(
        result.saved.map(s => studentClassNameMap.get(s.studentId)).filter(Boolean)
      )];
      const affectedStudentIds = [...new Set(result.saved.map(s => s.studentId).filter(Boolean))];
      realtimeHub.publish({
        type: 'attendance:updated',
        classNames: affectedClassNames,
        studentIds: affectedStudentIds,
        date: result.saved[0]?.date || null,
        session: cleanSession || 'both',
        updatedBy: req.authUser?.name || null,
      });

      // Non-blocking automatic Alpha & Bolos notification dispatch + live push
      dispatchAttendanceNotifications(result.saved)
        .then((triggeredCount) => {
          if (triggeredCount > 0) {
            realtimeHub.publish({
              type: 'notification:created',
              classNames: affectedClassNames,
              studentIds: affectedStudentIds,
              date: result.saved[0]?.date || null,
              updatedBy: req.authUser?.name || null,
            });
          }
        })
        .catch(() => {});

      res.json({
        success: true,
        savedCount: result.saved.length,
        records: result.saved,
        message: 'Absensi piket berhasil disimpan.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Helper internal: bangun profil kehadiran + status risiko (hijau/kuning/merah) untuk 1 siswa
  async function buildStudentAttendanceBundle(studentId, month) {
    const siswa = await prisma.siswa.findUnique({
      where: { id: studentId },
      include: {
        riwayatKelas: {
          include: { kelas: { include: { waliKelas: true } }, tahunAjar: true },
          where: { tahunAjar: { isActive: true } },
        },
      },
    });
    if (!siswa) return null;

    const dateFilter = {};
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const [y, m] = month.split('-');
      const start = new Date(`${y}-${m}-01T00:00:00.000Z`);
      const end = new Date(start);
      end.setUTCMonth(end.getUTCMonth() + 1);
      dateFilter.date = { gte: start, lt: end };
    }

    const [piketRows, mapelRows] = await Promise.all([
      prisma.absensi.findMany({
        where: { studentId, ...dateFilter },
        orderBy: { date: 'desc' },
        take: 100,
      }),
      prisma.absensiMapel.findMany({
        where: { studentId, ...dateFilter },
        include: { mapel: true, guru: true },
        orderBy: [{ date: 'desc' }, { jamKe: 'asc' }],
        take: 200,
      }),
    ]);

    const piketRecords = piketRows.map(a => ({
      id: a.id,
      date: a.date.toISOString().split('T')[0],
      statusPagi: a.statusPagi || '-',
      statusSore: a.statusSore || '-',
      updatedAt: a.updatedAt ? a.updatedAt.toISOString() : null,
    }));

    const mapelRecords = mapelRows.map(a => ({
      id: a.id,
      date: a.date.toISOString().split('T')[0],
      jamKe: a.jamKe,
      mapelId: a.mapelId,
      subject: a.mapel?.nama || '-',
      teacherName: a.guru?.name || '-',
      class: a.kelasName,
      status: a.status,
    }));

    const piketSummary = {
      totalHari: piketRecords.length,
      hadir: piketRecords.filter(r => r.statusPagi === 'hadir').length,
      izin: piketRecords.filter(r => r.statusPagi === 'izin').length,
      sakit: piketRecords.filter(r => r.statusPagi === 'sakit').length,
      alpha: piketRecords.filter(r => r.statusPagi === 'alpha').length,
      bolos: piketRecords.filter(r => r.statusPagi === 'hadir' && r.statusSore === 'alpha').length,
    };

    const mapelHadir = mapelRecords.filter(r => r.status === 'hadir').length;
    const mapelTotal = mapelRecords.length;
    const mapelSummary = {
      totalSesi: mapelTotal,
      hadir: mapelHadir,
      izin: mapelRecords.filter(r => r.status === 'izin').length,
      sakit: mapelRecords.filter(r => r.status === 'sakit').length,
      alpha: mapelRecords.filter(r => r.status === 'alpha').length,
      persentase: mapelTotal > 0 ? Math.round((mapelHadir / mapelTotal) * 100) : 0,
    };

    const activeKelas = siswa.riwayatKelas?.[0]?.kelas || null;
    const riskStatus = computeAttendanceRiskTier({ piketSummary, mapelSummary });

    return {
      success: true,
      month: month || 'all',
      student: {
        id: siswa.id,
        nomor: siswa.nomor || '-',
        name: siswa.name,
        class: activeKelas?.name || '-',
        gender: siswa.gender || 'L',
        status: siswa.status || 'aktif',
        phone: siswa.phone || '-',
        phone_parent: siswa.phone_parent || '-',
        alamat: siswa.alamat || '-',
        sekolah_asal: siswa.sekolah_asal || '-',
      },
      homeroomTeacher: activeKelas?.waliKelas
        ? { id: activeKelas.waliKelas.id, name: activeKelas.waliKelas.name, phone: activeKelas.waliKelas.phone || '-' }
        : null,
      summary: {
        piket: piketSummary,
        mapel: mapelSummary,
      },
      riskStatus,
      piketRecords,
      mapelRecords,
    };
  }

  // Relasi dasar profil kehadiran per siswa (strict ownership untuk wali_murid)
  router.get('/siswa/:id/absensi', requireStudentReadAccess, async (req, res) => {
    try {
      const bundle = await buildStudentAttendanceBundle(req.params.id, req.query.month);
      if (!bundle) {
        return res.status(404).json({ success: false, error: 'Data siswa tidak ditemukan.' });
      }
      res.json(bundle);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Portal Wali Murid: strictly scoped to req.authUser.studentId (read-only)
  router.get('/guardian/overview', requireRole('wali_murid', 'admin'), async (req, res) => {
    try {
      const targetStudentId =
        req.authUser.role === 'wali_murid'
          ? req.authUser.studentId
          : (req.query.studentId || req.authUser.studentId);

      if (!targetStudentId) {
        return res.status(400).json({
          success: false,
          error: 'Akun wali murid belum dihubungkan ke data siswa. Hubungi admin sekolah.',
        });
      }

      const bundle = await buildStudentAttendanceBundle(targetStudentId, req.query.month);
      if (!bundle) {
        return res.status(404).json({ success: false, error: 'Data siswa yang terhubung tidak ditemukan.' });
      }
      res.json(bundle);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Monitoring Wali Kelas: strictly scoped to Kelas.teacherId for non-admin/non-kepsek/non-staff
  router.get('/monitoring/homeroom', requireCapability('canMonitorHomeroom'), async (req, res) => {
    try {
      const { month, kelas: kelasQuery } = req.query;
      const whereKelas = {};
      const canViewAllClasses = req.authUser.role === 'admin' || req.authUser.role === 'staff' || req.authUser.capabilities?.canSuperviseClasses;
      if (!canViewAllClasses) {
        if (!req.authUser.teacherId || !(req.authUser.roles || []).includes('wali_kelas')) {
          return res.json({ success: true, month: month || 'all', classes: [], students: [], summary: { total: 0, hijau: 0, kuning: 0, merah: 0 } });
        }
        whereKelas.teacherId = req.authUser.teacherId;
      }

      const assignedClasses = await prisma.kelas.findMany({
        where: whereKelas,
        orderBy: { name: 'asc' },
        select: { id: true, name: true, grade: true, major: true },
      });

      if (assignedClasses.length === 0) {
        return res.json({ success: true, month: month || 'all', classes: [], students: [], summary: { total: 0, hijau: 0, kuning: 0, merah: 0 } });
      }

      const allowedClassNames = new Set(assignedClasses.map(c => c.name));
      const selectedClassName = kelasQuery && allowedClassNames.has(kelasQuery)
        ? kelasQuery
        : assignedClasses[0].name;

      const siswaList = await prisma.siswa.findMany({
        where: {
          status: 'aktif',
          riwayatKelas: {
            some: { kelas: { name: selectedClassName }, tahunAjar: { isActive: true } },
          },
        },
        orderBy: { name: 'asc' },
      });

      const dateFilter = {};
      if (month && /^\d{4}-\d{2}$/.test(month)) {
        const [y, m] = month.split('-');
        const start = new Date(`${y}-${m}-01T00:00:00.000Z`);
        const end = new Date(start);
        end.setUTCMonth(end.getUTCMonth() + 1);
        dateFilter.date = { gte: start, lt: end };
      }

      const studentIds = siswaList.map(s => s.id);
      const [piketAll, mapelAll] = studentIds.length > 0
        ? await Promise.all([
            prisma.absensi.findMany({
              where: { studentId: { in: studentIds }, ...dateFilter },
              select: { studentId: true, statusPagi: true, statusSore: true },
            }),
            prisma.absensiMapel.findMany({
              where: { studentId: { in: studentIds }, ...dateFilter },
              select: { studentId: true, status: true },
            }),
          ])
        : [[], []];

      // O(N + M) grouping by studentId instead of O(N * M) nested .filter()
      const piketByStudent = new Map();
      for (const row of piketAll) {
        const list = piketByStudent.get(row.studentId);
        if (list) list.push(row);
        else piketByStudent.set(row.studentId, [row]);
      }
      const mapelByStudent = new Map();
      for (const row of mapelAll) {
        const list = mapelByStudent.get(row.studentId);
        if (list) list.push(row);
        else mapelByStudent.set(row.studentId, [row]);
      }

      const tierRank = { merah: 0, kuning: 1, hijau: 2 };
      const rows = siswaList.map(s => {
        const pRows = piketByStudent.get(s.id) || [];
        const mRows = mapelByStudent.get(s.id) || [];
        const piketSummary = {
          totalHari: pRows.length,
          hadir: pRows.filter(r => r.statusPagi === 'hadir').length,
          izin: pRows.filter(r => r.statusPagi === 'izin').length,
          sakit: pRows.filter(r => r.statusPagi === 'sakit').length,
          alpha: pRows.filter(r => r.statusPagi === 'alpha').length,
          bolos: pRows.filter(r => r.statusPagi === 'hadir' && r.statusSore === 'alpha').length,
        };
        const mHadir = mRows.filter(r => r.status === 'hadir').length;
        const mapelSummary = {
          totalSesi: mRows.length,
          hadir: mHadir,
          izin: mRows.filter(r => r.status === 'izin').length,
          sakit: mRows.filter(r => r.status === 'sakit').length,
          alpha: mRows.filter(r => r.status === 'alpha').length,
          persentase: mRows.length > 0 ? Math.round((mHadir / mRows.length) * 100) : 0,
        };
        const riskStatus = computeAttendanceRiskTier({ piketSummary, mapelSummary });
        return {
          id: s.id,
          nomor: s.nomor || '-',
          name: s.name,
          class: selectedClassName,
          phone_parent: s.phone_parent || '-',
          piket: piketSummary,
          mapel: mapelSummary,
          riskStatus,
        };
      }).sort((a, b) => (tierRank[a.riskStatus.tier] ?? 2) - (tierRank[b.riskStatus.tier] ?? 2) || a.name.localeCompare(b.name));

      res.json({
        success: true,
        month: month || 'all',
        selectedClass: selectedClassName,
        classes: assignedClasses,
        summary: {
          total: rows.length,
          hijau: rows.filter(r => r.riskStatus.tier === 'hijau').length,
          kuning: rows.filter(r => r.riskStatus.tier === 'kuning').length,
          merah: rows.filter(r => r.riskStatus.tier === 'merah').length,
        },
        students: rows,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 6. MONITORING KELAS (PENGAWAS KELAS LIVE - KEPSEK & ADMIN)
  // ==========================================
  router.get('/monitoring/kelas', requireCapability('canSuperviseClasses'), async (req, res) => {
    try {
      const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const now = new Date();
      const jktDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
      const day = req.query.day || days[now.getDay()] || 'Senin';
      const jamKe = Number(req.query.jamKe) || 1;
      const dateStr = req.query.date || jktDateStr;
      const targetDate = new Date(`${dateStr}T00:00:00.000Z`);

      const [kelasList, jadwalList, absenGuruList, absenMapelList] = await Promise.all([
        prisma.kelas.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, major: true, totalStudents: true } }),
        prisma.jadwal.findMany({
          where: { day, jamKe },
          include: { subject: { select: { nama: true } }, teacher: { select: { name: true } } },
        }),
        prisma.absensiGuru.findMany({
          where: { tanggal: targetDate },
          select: { guruId: true, status: true, jamMasuk: true },
        }),
        prisma.absensiMapel.findMany({
          where: { date: targetDate, jamKe },
          select: { kelasName: true, mapelId: true, status: true, student: { select: { name: true } } },
        }),
      ]);

      const guruPresentSet = new Set(absenGuruList.filter(a => a.status === 'hadir' || a.jamMasuk).map(a => a.guruId));

      const items = kelasList.map(k => {
        const sched = jadwalList.find(j => j.className === k.name);
        if (!sched) {
          return {
            kelasId: k.id,
            kelasName: k.name,
            major: k.major,
            totalStudents: k.totalStudents || 0,
            status: 'tidak_ada_jadwal',
            schedule: null,
            absenCount: 0,
            attendanceSummary: { hadir: 0, izin: 0, sakit: 0, alpha: 0 },
            absentStudents: [],
          };
        }
        const mapelEntries = absenMapelList.filter(a => a.kelasName === k.name && a.mapelId === sched.subjectId);
        let status = 'kosong';
        if (mapelEntries.length > 0) status = 'selesai';
        else if (guruPresentSet.has(sched.teacherId)) status = 'guru_hadir';

        const attendanceSummary = {
          hadir: mapelEntries.filter(e => e.status === 'hadir').length,
          izin: mapelEntries.filter(e => e.status === 'izin').length,
          sakit: mapelEntries.filter(e => e.status === 'sakit').length,
          alpha: mapelEntries.filter(e => e.status === 'alpha').length,
        };
        const absentStudents = mapelEntries
          .filter(e => e.status !== 'hadir')
          .map(e => ({ name: e.student?.name || '-', status: e.status }));

        return {
          kelasId: k.id,
          kelasName: k.name,
          major: k.major,
          totalStudents: k.totalStudents || 0,
          status,
          absenCount: mapelEntries.length,
          attendanceSummary,
          absentStudents,
          schedule: {
            id: sched.id,
            subjectId: sched.subjectId,
            subject: sched.subject?.nama || '-',
            teacherId: sched.teacherId,
            teacher: sched.teacher?.name || '-',
            room: sched.room || '-',
            jamKe: sched.jamKe,
          },
        };
      });

      res.json({ day, jamKe, date: dateStr, updatedAt: new Date().toISOString(), items });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // 7. NILAI SISWA (CRUD)
  // ==========================================
  router.get('/nilai', requireAuth, async (req, res) => {
    try {
      const { studentId, mapelId, kelas, subject, type } = req.query;
      const where = {};
      if (req.authUser.role === 'wali_murid') {
        where.siswaId = req.authUser.studentId || '__no_linked_student__';
      } else if (studentId) {
        where.siswaId = studentId;
      }
      if (mapelId) where.mapelId = mapelId;
      if (type) where.jenis = type;

      const list = await prisma.nilai.findMany({
        where,
        include: {
          siswa: {
            include: {
              riwayatKelas: { include: { kelas: true }, where: { tahunAjar: { isActive: true } } },
            },
          },
          mapel: true,
          tahunAjar: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      let mapped = list.map(n => ({
        id: n.id,
        studentId: n.siswaId,
        studentName: n.siswa?.name || '-',
        class: n.siswa?.riwayatKelas?.[0]?.kelas?.name || '-',
        mapelId: n.mapelId,
        subject: n.mapel?.nama || '-',
        type: n.jenis,
        score: n.score,
        maxScore: n.maxScore,
        semester: n.tahunAjar?.semester || 1,
        createdAt: n.createdAt,
      }));
      if (kelas) mapped = mapped.filter(m => m.class === kelas);
      if (subject) mapped = mapped.filter(m => m.subject === subject);
      res.json(mapped);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/nilai', requireCapability('canInputGrades'), async (req, res) => {
    try {
      const { studentId, mapelId, subject, type, score, maxScore } = req.body || {};
      const numScore = Number(score);
      let resolvedMapel = null;
      if (mapelId) {
        resolvedMapel = await prisma.mataPelajaran.findUnique({ where: { id: String(mapelId).trim() } });
      }
      if (!resolvedMapel && subject) {
        resolvedMapel = await prisma.mataPelajaran.findFirst({ where: { nama: String(subject).trim() } });
      }
      const resolvedMapelId = resolvedMapel?.id;
      if (!studentId || !resolvedMapelId || !type || Number.isNaN(numScore) || numScore < 0 || numScore > 100) {
        return res.status(400).json({ success: false, error: 'Siswa, mapel, jenis, dan nilai (0–100) wajib diisi dengan benar.' });
      }

      const studentWithClass = await prisma.siswa.findUnique({
        where: { id: studentId },
        include: {
          riwayatKelas: {
            where: { tahunAjar: { isActive: true } },
            include: { kelas: { select: { id: true, name: true } } },
            take: 1,
          },
        },
      });
      if (!studentWithClass) {
        return res.status(404).json({ success: false, error: 'Data siswa tidak ditemukan.' });
      }
      const studentClass = studentWithClass.riwayatKelas?.[0]?.kelas || null;
      if (
        !isTeacherAssignedToPair(req.authUser, {
          subjectId: resolvedMapelId,
          subjectName: resolvedMapel?.nama || subject,
          kelasId: studentClass?.id || null,
          className: studentClass?.name || null,
        })
      ) {
        return res.status(403).json({
          success: false,
          error: `Anda tidak memiliki penugasan nilai untuk ${resolvedMapel?.nama || subject} di kelas ${studentClass?.name || '-'}.`,
        });
      }

      const activeTa = await resolveActiveTahunAjar();
      if (!activeTa) return res.status(400).json({ success: false, error: 'Belum ada Tahun Ajar aktif.' });

      const created = await prisma.nilai.create({
        data: {
          siswaId: studentId,
          mapelId: resolvedMapelId,
          tahunAjarId: activeTa.id,
          jenis: String(type).trim(),
          score: Math.round(numScore),
          maxScore: Number(maxScore) || 100,
        },
        include: { siswa: true, mapel: true },
      });
      res.json({
        success: true,
        data: {
          id: created.id,
          studentId: created.siswaId,
          studentName: created.siswa?.name || '-',
          mapelId: created.mapelId,
          subject: created.mapel?.nama || '-',
          type: created.jenis,
          score: created.score,
          maxScore: created.maxScore,
          semester: activeTa.semester || 1,
        },
        message: 'Nilai siswa berhasil disimpan.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/nilai/:id', requireCapability('canInputGrades'), async (req, res) => {
    try {
      const { mapelId, subject, type, score, maxScore } = req.body || {};
      const numScore = Number(score);
      if (Number.isNaN(numScore) || numScore < 0 || numScore > 100) {
        return res.status(400).json({ success: false, error: 'Nilai harus berada di rentang 0–100.' });
      }
      const existing = await prisma.nilai.findUnique({
        where: { id: req.params.id },
        include: {
          mapel: true,
          siswa: {
            include: {
              riwayatKelas: {
                where: { tahunAjar: { isActive: true } },
                include: { kelas: { select: { id: true, name: true } } },
                take: 1,
              },
            },
          },
        },
      });
      if (!existing) return res.status(404).json({ success: false, error: 'Data nilai tidak ditemukan.' });

      let resolvedMapel = existing.mapel;
      if (mapelId) {
        resolvedMapel = await prisma.mataPelajaran.findUnique({ where: { id: String(mapelId).trim() } }) || resolvedMapel;
      } else if (subject) {
        resolvedMapel = await prisma.mataPelajaran.findFirst({ where: { nama: String(subject).trim() } }) || resolvedMapel;
      }
      const studentClass = existing.siswa?.riwayatKelas?.[0]?.kelas || null;
      if (
        !isTeacherAssignedToPair(req.authUser, {
          subjectId: resolvedMapel?.id || existing.mapelId,
          subjectName: resolvedMapel?.nama || subject,
          kelasId: studentClass?.id || null,
          className: studentClass?.name || null,
        })
      ) {
        return res.status(403).json({
          success: false,
          error: `Anda tidak memiliki izin mengubah nilai ${resolvedMapel?.nama || ''} di kelas ${studentClass?.name || '-'}.`,
        });
      }

      const updated = await prisma.nilai.update({
        where: { id: req.params.id },
        data: {
          ...(resolvedMapel?.id ? { mapelId: resolvedMapel.id } : {}),
          ...(type ? { jenis: String(type).trim() } : {}),
          score: Math.round(numScore),
          ...(maxScore ? { maxScore: Number(maxScore) } : {}),
        },
        include: { siswa: true, mapel: true },
      });
      await logAudit(req, {
        action: 'GRADE_UPDATE',
        target: `${updated.siswa?.name || updated.siswaId} (${updated.mapel?.nama || updated.mapelId} - ${updated.jenis})`,
        detail: { score: updated.score },
      });
      res.json({ success: true, message: 'Nilai siswa berhasil diperbarui.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/nilai/:id', requireCapability('canInputGrades'), async (req, res) => {
    try {
      const existing = await prisma.nilai.findUnique({
        where: { id: req.params.id },
        include: {
          mapel: true,
          siswa: {
            include: {
              riwayatKelas: {
                where: { tahunAjar: { isActive: true } },
                include: { kelas: { select: { id: true, name: true } } },
                take: 1,
              },
            },
          },
        },
      });
      if (!existing) return res.status(404).json({ success: false, error: 'Data nilai tidak ditemukan.' });
      const studentClass = existing.siswa?.riwayatKelas?.[0]?.kelas || null;
      if (
        !isTeacherAssignedToPair(req.authUser, {
          subjectId: existing.mapelId,
          subjectName: existing.mapel?.nama,
          kelasId: studentClass?.id || null,
          className: studentClass?.name || null,
        })
      ) {
        return res.status(403).json({
          success: false,
          error: `Anda tidak memiliki izin menghapus nilai ${existing.mapel?.nama || ''} di kelas ${studentClass?.name || '-'}.`,
        });
      }
      await prisma.nilai.delete({ where: { id: req.params.id } });
      await logAudit(req, {
        action: 'GRADE_DELETE',
        target: `${existing.siswa?.name || existing.siswaId} (${existing.mapel?.nama || existing.mapelId} - ${existing.jenis})`,
        detail: { previousScore: existing.score },
      });
      res.json({ success: true, message: 'Data nilai berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 8. ATURAN POIN & POIN SIKAP
  // ==========================================
  router.get('/aturan-poin', async (req, res) => {
    try {
      const rules = await prisma.aturanPoin.findMany({ orderBy: [{ kategori: 'asc' }, { nama: 'asc' }] });
      res.json(rules);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/aturan-poin', requireRole('admin'), async (req, res) => {
    try {
      const { kategori, nama, poin, deskripsi } = req.body || {};
      if (!nama || poin === undefined) return res.status(400).json({ success: false, error: 'Nama aturan dan poin wajib diisi.' });
      const created = await prisma.aturanPoin.create({
        data: {
          kategori: kategori === 'negatif' ? 'negatif' : 'positif',
          nama: String(nama).trim(),
          poin: Number(poin),
          deskripsi: deskripsi ? String(deskripsi).trim() : null,
        },
      });
      res.json({ success: true, data: created, message: 'Aturan poin berhasil ditambahkan.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/aturan-poin/:id', requireRole('admin'), async (req, res) => {
    try {
      const { kategori, nama, poin, deskripsi } = req.body || {};
      await prisma.aturanPoin.update({
        where: { id: req.params.id },
        data: {
          kategori: kategori === 'negatif' ? 'negatif' : 'positif',
          nama: String(nama || '').trim(),
          poin: Number(poin),
          deskripsi: deskripsi ? String(deskripsi).trim() : null,
        },
      });
      res.json({ success: true, message: 'Aturan poin berhasil diperbarui.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/aturan-poin/:id', requireRole('admin'), async (req, res) => {
    try {
      await prisma.aturanPoin.delete({ where: { id: req.params.id } });
      res.json({ success: true, message: 'Aturan poin berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/poin-sikap', requireAuth, async (req, res) => {
    try {
      const { siswaId } = req.query;
      const where = req.authUser.role === 'wali_murid'
        ? { siswaId: req.authUser.studentId || '__no_linked_student__' }
        : (siswaId ? { siswaId } : {});
      const items = await prisma.poinSikap.findMany({
        where,
        include: {
          siswa: {
            include: {
              riwayatKelas: { include: { kelas: true }, where: { tahunAjar: { isActive: true } } },
            },
          },
          aturanPoin: true,
        },
        orderBy: { tanggal: 'desc' },
      });
      res.json(items.map(p => ({
        id: p.id,
        siswaId: p.siswaId,
        siswaName: p.siswa?.name || '-',
        class: p.siswa?.riwayatKelas?.[0]?.kelas?.name || '-',
        tanggal: p.tanggal.toISOString().split('T')[0],
        aturanPoinId: p.aturanPoinId,
        aturanNama: p.aturanPoin?.nama || '-',
        poin: p.poin,
        keterangan: p.keterangan || '',
        pencatat: p.pencatat || 'Admin',
      })));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/poin-sikap', requireRole('admin', 'guru'), async (req, res) => {
    try {
      const { siswaId, aturanPoinId, tanggal, keterangan, pencatat } = req.body || {};
      if (!siswaId || !aturanPoinId) return res.status(400).json({ success: false, error: 'Siswa dan aturan poin wajib dipilih.' });
      const aturan = await prisma.aturanPoin.findUnique({ where: { id: aturanPoinId } });
      if (!aturan) return res.status(404).json({ success: false, error: 'Aturan poin tidak ditemukan.' });
      const activeTa = await resolveActiveTahunAjar();

      const created = await prisma.poinSikap.create({
        data: {
          siswaId,
          aturanPoinId,
          tahunAjarId: activeTa?.id || null,
          tanggal: new Date(`${tanggal || new Date().toISOString().split('T')[0]}T00:00:00.000Z`),
          poin: aturan.poin,
          keterangan: keterangan ? String(keterangan).trim() : null,
          pencatat: pencatat || req.authUser?.name || 'Admin',
        },
        include: { siswa: true, aturanPoin: true },
      });
      res.json({
        success: true,
        data: {
          id: created.id,
          siswaId: created.siswaId,
          siswaName: created.siswa?.name || '-',
          tanggal: created.tanggal.toISOString().split('T')[0],
          aturanPoinId: created.aturanPoinId,
          aturanNama: created.aturanPoin?.nama || '-',
          poin: created.poin,
          keterangan: created.keterangan || '',
          pencatat: created.pencatat || 'Admin',
        },
        message: 'Poin sikap berhasil dicatat.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/poin-sikap/:id', requireRole('admin', 'guru'), async (req, res) => {
    try {
      await prisma.poinSikap.delete({ where: { id: req.params.id } });
      res.json({ success: true, message: 'Catatan poin sikap berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 9. BERITA PUBLIK, INFO INTERNAL SIA & ANTREAN REDAKSI PORTAL
  // ==========================================
  const loadDecodedBeritaPrisma = async () => {
    try {
      const list = await prisma.berita.findMany({ orderBy: { date: 'desc' } });
      if (list.length === 0) {
        return MOCK_NEWS.map((n) => decodeEditorialRecord({ ...n, isPublished: true })).filter(Boolean);
      }
      return list.map((b) => decodeEditorialRecord(b)).filter(Boolean);
    } catch {
      return MOCK_NEWS.map((n) => decodeEditorialRecord({ ...n, isPublished: true })).filter(Boolean);
    }
  };

  router.get('/berita', async (req, res) => {
    try {
      const decoded = await loadDecodedBeritaPrisma();
      const wantsAll = req.query.all === '1' || req.query.all === 'true';
      const caps = getEditorialCapabilities(req.authUser);

      if (wantsAll && caps.canModeratePortalNews) {
        return res.json(sortEditorialList(decoded));
      }

      const publicList = sortEditorialList(decoded.filter((item) => isVisibleToPublic(item))).map(
        (item) => toPublicArticleView(item)
      );
      res.json(publicList);
    } catch {
      const fallback = MOCK_NEWS.map((n) => toPublicArticleView(decodeEditorialRecord({ ...n, isPublished: true })));
      res.json(fallback);
    }
  });

  // Papan Info Internal Khusus SIA (tidak pernah terekspos ke publik)
  router.get('/berita/internal', requireAuth, async (req, res) => {
    try {
      const decoded = await loadDecodedBeritaPrisma();
      const caps = getEditorialCapabilities(req.authUser);
      const includeExpired =
        (req.query.includeExpired === '1' || req.query.includeExpired === 'true') &&
        caps.canPublishInternalNews;
      const internalItems = sortEditorialList(
        decoded.filter((item) => isVisibleToInternalUser(item, req.authUser, { includeExpired }))
      );
      res.json({ success: true, data: internalItems });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Riwayat Tulisan Saya (Guru Mapel / Wakasek / Kepsek / Staff / Admin)
  router.get('/berita/mine', requireRole('admin', 'staff', 'kepsek', 'guru'), async (req, res) => {
    try {
      const decoded = await loadDecodedBeritaPrisma();
      const mine = sortEditorialList(
        decoded.filter((item) => item.authorUserId && item.authorUserId === req.authUser.id)
      );
      res.json({ success: true, data: mine });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Antrean Redaksi Portal Control Unit (Admin Profil / Staff)
  router.get('/berita/queue', requireRole('admin', 'staff'), async (req, res) => {
    try {
      const decoded = sortEditorialList(await loadDecodedBeritaPrisma());
      const counts = computeEditorialCounts(decoded);
      const statusFilter = String(req.query.status || 'all').trim().toLowerCase();
      const visibilityFilter = String(req.query.visibility || 'all').trim().toLowerCase();
      const filtered = decoded.filter((item) => {
        const matchStatus = statusFilter === 'all' || item.status === statusFilter;
        const matchVis = visibilityFilter === 'all' || item.visibility === visibilityFilter;
        return matchStatus && matchVis;
      });
      res.json({ success: true, data: filtered, counts });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/berita/:id', async (req, res) => {
    try {
      let decoded = null;
      try {
        const item = await prisma.berita.findUnique({ where: { id: req.params.id } });
        if (item) decoded = decodeEditorialRecord(item);
      } catch {
        // fall back to static seed if table not yet migrated
      }
      if (!decoded) {
        const fallback = MOCK_NEWS.find((n) => n.id === req.params.id);
        if (fallback) decoded = decodeEditorialRecord({ ...fallback, isPublished: true });
      }
      if (!decoded) return res.status(404).json({ error: 'Berita tidak ditemukan' });

      const caps = getEditorialCapabilities(req.authUser);
      if (isVisibleToPublic(decoded)) {
        return res.json(caps.canModeratePortalNews ? decoded : toPublicArticleView(decoded));
      }
      if (req.authUser) {
        const isAuthor = decoded.authorUserId && decoded.authorUserId === req.authUser.id;
        if (caps.canModeratePortalNews || isAuthor || isVisibleToInternalUser(decoded, req.authUser)) {
          return res.json(decoded);
        }
      }
      return res.status(404).json({ error: 'Berita tidak ditemukan' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/berita', requireRole('admin', 'staff', 'kepsek', 'guru'), async (req, res) => {
    try {
      const prepared = validateAndPrepareEditorialPayload(req.body || {}, req.authUser);
      if (!prepared.valid) {
        return res.status(prepared.statusCode || 400).json({ success: false, error: prepared.error });
      }
      const { dbFields, status, visibility } = prepared;
      const created = await prisma.berita.create({
        data: {
          title: dbFields.title,
          excerpt: dbFields.excerpt,
          content: dbFields.content,
          category: dbFields.category,
          author: dbFields.author,
          date: new Date(`${dbFields.date}T00:00:00.000Z`),
          image: dbFields.image,
          isPublished: dbFields.isPublished,
        },
      });
      const decoded = decodeEditorialRecord(created);
      let bridgeSync = { attempted: false, synced: false };
      if ((visibility === 'publik' || visibility === 'keduanya') && status === 'menunggu_review') {
        bridgeSync = await forwardEditorialDraftToPortal(decoded);
      }
      await logAudit(req, {
        action: 'EDITORIAL_CREATE',
        target: `${decoded.title} (${visibility}/${status})`,
        detail: {
          id: decoded.id,
          visibility,
          status,
          category: decoded.category,
          majorTag: decoded.majorTag,
          bridgeSynced: bridgeSync.synced,
        },
      });
      const msg =
        status === 'draft'
          ? 'Draf artikel berhasil disimpan.'
          : status === 'menunggu_review'
            ? bridgeSync.synced
              ? 'Artikel berhasil dikirim ke Antrean Review Admin Profil (tersinkron ke Web Profil).'
              : 'Artikel berhasil dikirim ke Antrean Review Admin Profil.'
            : visibility === 'internal'
              ? 'Info internal berhasil diterbitkan di Client SIA.'
              : 'Berita berhasil diterbitkan.';
      res.json({ success: true, data: decoded, bridgeSync, message: msg });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/berita/:id/review', requireRole('admin', 'staff'), async (req, res) => {
    try {
      const raw = await prisma.berita.findUnique({ where: { id: req.params.id } });
      if (!raw) return res.status(404).json({ success: false, error: 'Artikel tidak ditemukan.' });
      const existing = decodeEditorialRecord(raw);
      const reviewed = applyEditorialReviewAction(existing, req.body || {}, req.authUser);
      if (!reviewed.valid) {
        return res.status(reviewed.statusCode || 400).json({ success: false, error: reviewed.error });
      }
      const { dbFields, action } = reviewed;
      const updated = await prisma.berita.update({
        where: { id: req.params.id },
        data: {
          title: dbFields.title,
          excerpt: dbFields.excerpt,
          content: dbFields.content,
          category: dbFields.category,
          image: dbFields.image,
          isPublished: dbFields.isPublished,
        },
      });
      const decoded = decodeEditorialRecord(updated);
      await logAudit(req, {
        action: `EDITORIAL_${action.toUpperCase()}`,
        target: decoded.title,
        detail: { id: decoded.id, status: decoded.status, pinned: decoded.pinned },
      });
      const actionMsg = {
        approve: 'Artikel disetujui dan langsung tayang di Website Profil.',
        revise: 'Artikel dikembalikan ke penulis dengan catatan revisi.',
        archive: 'Artikel disembunyikan dan dipindahkan ke arsip.',
        unarchive: 'Artikel dipulihkan dan tayang kembali.',
        pin: 'Artikel disematkan di urutan paling atas.',
        unpin: 'Sematan artikel dilepas.',
      }[action] || 'Status artikel diperbarui.';
      res.json({ success: true, data: decoded, message: actionMsg });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/berita/:id', requireRole('admin', 'staff', 'kepsek', 'guru'), async (req, res) => {
    try {
      const raw = await prisma.berita.findUnique({ where: { id: req.params.id } });
      if (!raw) return res.status(404).json({ success: false, error: 'Berita tidak ditemukan.' });
      const existing = decodeEditorialRecord(raw);
      const prepared = validateAndPrepareEditorialPayload(req.body || {}, req.authUser, { existing });
      if (!prepared.valid) {
        return res.status(prepared.statusCode || 400).json({ success: false, error: prepared.error });
      }
      const { dbFields } = prepared;
      const updated = await prisma.berita.update({
        where: { id: req.params.id },
        data: {
          title: dbFields.title,
          excerpt: dbFields.excerpt,
          content: dbFields.content,
          category: dbFields.category,
          author: dbFields.author,
          date: new Date(`${dbFields.date}T00:00:00.000Z`),
          image: dbFields.image,
          isPublished: dbFields.isPublished,
        },
      });
      const decoded = decodeEditorialRecord(updated);
      res.json({ success: true, data: decoded, message: 'Artikel berhasil diperbarui.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/berita/:id', requireRole('admin', 'staff', 'kepsek', 'guru'), async (req, res) => {
    try {
      const raw = await prisma.berita.findUnique({ where: { id: req.params.id } });
      if (!raw) return res.status(404).json({ success: false, error: 'Berita tidak ditemukan.' });
      const existing = decodeEditorialRecord(raw);
      const caps = getEditorialCapabilities(req.authUser);
      if (!caps.canModeratePortalNews) {
        const isAuthor = existing.authorUserId && existing.authorUserId === req.authUser.id;
        if (!isAuthor || (existing.status !== 'draft' && existing.status !== 'revisi')) {
          return res.status(403).json({
            success: false,
            error: 'Anda hanya dapat menghapus draf atau tulisan revisi milik Anda sendiri.',
          });
        }
      }
      await prisma.berita.delete({ where: { id: req.params.id } });
      res.json({ success: true, message: 'Berita berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 10. PPDB (UNIFIED ONLINE + OFFLINE, STATELESS QR PACKET & PER-MAJOR FEES)
  // ==========================================
  const PPDB_CONFIG_TTL_MS = 60 * 1000;
  let ppdbConfigCache = { expiresAt: 0, value: null };

  const loadPpdbConfig = async ({ bypassCache = false } = {}) => {
    const now = Date.now();
    if (!bypassCache && ppdbConfigCache.value && ppdbConfigCache.expiresAt > now) {
      return ppdbConfigCache.value;
    }
    let resolved = { ...DEFAULT_PPDB_CONFIG };
    try {
      const latest = await prisma.logAktivitas.findFirst({
        where: { action: 'PPDB_CONFIG_SAVED' },
        orderBy: { createdAt: 'desc' },
        select: { detail: true },
      });
      if (latest?.detail) {
        const parsed = JSON.parse(latest.detail);
        resolved = sanitizePpdbConfig(parsed, DEFAULT_PPDB_CONFIG);
      }
    } catch (err) {
      console.warn('loadPpdbConfig fallback to defaults:', err.message);
    }
    ppdbConfigCache = { expiresAt: now + PPDB_CONFIG_TTL_MS, value: resolved };
    return resolved;
  };

  const buildPpdbMeta = (cfg) => ({
    ppdbYear: cfg.ppdbYear,
    ppdbContactWhatsapp: cfg.ppdbContactWhatsapp,
    ppdbAcceptanceNote: cfg.ppdbAcceptanceNote,
    ppdbRequirements: cfg.ppdbRequirements,
  });

  router.get('/ppdb/public-config', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const cfg = await loadPpdbConfig();
      res.json({
        success: true,
        data: {
          ...cfg,
          challenge: createPpdbChallenge(),
        },
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/ppdb/config', requireRole('admin', 'staff', 'kepsek'), async (req, res) => {
    try {
      const cfg = await loadPpdbConfig({ bypassCache: true });
      res.json({ success: true, data: cfg });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/ppdb/config', requireRole('admin'), async (req, res) => {
    try {
      const current = await loadPpdbConfig({ bypassCache: true });
      const sanitized = sanitizePpdbConfig(req.body || {}, current);
      await prisma.logAktivitas.create({
        data: {
          userId: req.authUser?.id || null,
          userName: req.authUser?.name || 'Admin',
          action: 'PPDB_CONFIG_SAVED',
          target: 'Konfigurasi PPDB',
          detail: JSON.stringify(sanitized),
        },
      });
      ppdbConfigCache = { expiresAt: Date.now() + PPDB_CONFIG_TTL_MS, value: sanitized };
      await logAudit(req, {
        action: 'PPDB_CONFIG_UPDATE',
        target: `PPDB ${sanitized.ppdbYear}`,
        detail: {
          ppdbOpen: sanitized.ppdbOpen,
          ppdbYear: sanitized.ppdbYear,
          majorsConfigured: Object.keys(sanitized.ppdbFeesByMajor),
        },
      });
      res.json({
        success: true,
        data: sanitized,
        message: 'Pengaturan PPDB dan rincian biaya per jurusan berhasil disimpan.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Public QR scan download endpoint — strictly requires valid 30-min HMAC token (no public lookup by regNumber)
  router.get('/ppdb/packet', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const token = String(req.query.token || '').trim();
      const verified = verifyPpdbPacketToken(token);
      const cfg = await loadPpdbConfig();
      if (!verified.valid) {
        const isExpired = verified.reason === 'expired';
        return res.status(isExpired ? 410 : 400).json({
          success: false,
          expired: isExpired,
          ppdbContactWhatsapp: cfg.ppdbContactWhatsapp,
          error: isExpired
            ? 'Tautan barcode unduhan sudah kedaluwarsa (batas 30 menit demi privasi data). Cukup sebutkan Nama atau Nomor Pendaftaran ke Panitia di sekolah untuk dicetakkan ulang.'
            : 'Tautan barcode berkas tidak valid. Jika perlu salinan berkas, hubungi Panitia PPDB di sekolah.',
        });
      }
      const record = await prisma.ppdbRegistration.findUnique({ where: { id: verified.id } });
      if (!record) {
        return res.status(404).json({
          success: false,
          ppdbContactWhatsapp: cfg.ppdbContactWhatsapp,
          error: 'Data pendaftaran tidak ditemukan.',
        });
      }
      const decoded = decodePpdbRecord(record);
      res.json({
        success: true,
        data: decoded,
        feeBreakdown: getFeeBreakdownForMajor(cfg, decoded.majorChoice),
        ppdbMeta: buildPpdbMeta(cfg),
        expiresAt: verified.expiresAt,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Admin / Staff Offline Counter Registration (bypasses public rate limit & captcha)
  router.post('/ppdb/offline', requireRole('admin', 'staff'), async (req, res) => {
    try {
      const validation = validatePpdbSubmission(req.body, { isOfflineAdmin: true });
      if (!validation.valid) {
        return res.status(validation.status || 400).json({ success: false, error: validation.error });
      }
      const clean = validation.data;
      const cfg = await loadPpdbConfig();
      const now = new Date();
      const regNumber = await generateUniqueRegNumber(now.getFullYear(), async (candidate) => {
        const existing = await prisma.ppdbRegistration.findUnique({
          where: { regNumber: candidate },
          select: { id: true },
        });
        return Boolean(existing);
      });

      const created = await prisma.ppdbRegistration.create({
        data: {
          regNumber,
          name: clean.name,
          nisn: clean.nisn,
          gender: clean.gender,
          schoolOrigin: clean.schoolOrigin,
          majorChoice: clean.majorChoice,
          phoneStudent: clean.phoneStudent,
          phoneParent: clean.phoneParent,
          email: clean.email,
          address: clean.address,
          track: clean.track,
          status: VALID_PPDB_STATUSES.has(req.body?.status) ? req.body.status : 'Diterima',
          notes: encodePpdbNotesWithSource(clean.notes, 'Offline'),
        },
      });

      const decoded = decodePpdbRecord(created);
      const { token: packetToken, expiresAt: packetExpiresAt } = signPpdbPacketToken(created.id);
      await logAudit(req, {
        action: 'PPDB_OFFLINE_CREATE',
        target: `${decoded.name} (${decoded.regNumber})`,
        detail: { majorChoice: decoded.majorChoice, track: decoded.track, source: 'Offline' },
      });

      res.json({
        success: true,
        data: decoded,
        packetToken,
        packetExpiresAt,
        feeBreakdown: getFeeBreakdownForMajor(cfg, decoded.majorChoice),
        ppdbMeta: buildPpdbMeta(cfg),
        message: `Pendaftar loket offline ${decoded.name} (${decoded.regNumber}) berhasil dicatat.`,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Public Online Registration
  router.post('/ppdb', async (req, res) => {
    try {
      const cfg = await loadPpdbConfig();
      if (!cfg.ppdbOpen) {
        return res.status(403).json({
          success: false,
          closed: true,
          error: cfg.ppdbClosedMessage || 'Pendaftaran PPDB sedang ditutup sementara.',
        });
      }

      const validation = validatePpdbSubmission(req.body, { isOfflineAdmin: false });
      if (!validation.valid) {
        return res.status(validation.status || 400).json({
          success: false,
          error: validation.error,
          nextChallenge: createPpdbChallenge(),
        });
      }

      const clean = validation.data;
      const now = new Date();
      const yearStart = new Date(Date.UTC(now.getFullYear(), 0, 1));

      // Anti-duplicate check by normalized student WhatsApp number for active year
      const duplicate = await prisma.ppdbRegistration.findFirst({
        where: {
          phoneStudent: clean.phoneStudent,
          status: { not: 'Ditolak' },
          createdAt: { gte: yearStart },
        },
        select: { id: true, regNumber: true },
      });
      if (duplicate) {
        return res.status(409).json({
          success: false,
          duplicate: true,
          error:
            'Nomor WhatsApp siswa ini sudah terdaftar sebelumnya. Jika kamu lupa menyimpan berkas, tidak perlu daftar ulang — cukup datang ke sekolah dan sebutkan Nama kamu ke Panitia untuk dicetakkan salinannya.',
          nextChallenge: createPpdbChallenge(),
        });
      }

      const regNumber = await generateUniqueRegNumber(now.getFullYear(), async (candidate) => {
        const existing = await prisma.ppdbRegistration.findUnique({
          where: { regNumber: candidate },
          select: { id: true },
        });
        return Boolean(existing);
      });

      const created = await prisma.ppdbRegistration.create({
        data: {
          regNumber,
          name: clean.name,
          nisn: clean.nisn,
          gender: clean.gender,
          schoolOrigin: clean.schoolOrigin,
          majorChoice: clean.majorChoice,
          phoneStudent: clean.phoneStudent,
          phoneParent: clean.phoneParent,
          email: clean.email,
          address: clean.address,
          track: clean.track,
          status: 'Menunggu Verifikasi',
          notes: encodePpdbNotesWithSource('', 'Online'),
        },
      });

      const decoded = decodePpdbRecord(created);
      const { token: packetToken, expiresAt: packetExpiresAt } = signPpdbPacketToken(created.id);

      res.json({
        success: true,
        data: decoded,
        packetToken,
        packetExpiresAt,
        feeBreakdown: getFeeBreakdownForMajor(cfg, decoded.majorChoice),
        ppdbMeta: buildPpdbMeta(cfg),
        nextChallenge: createPpdbChallenge(),
        message: 'Pendaftaran berhasil dikirim! Simpan atau unduh berkas PDF resmi kamu sekarang.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/ppdb', requireRole('admin', 'staff', 'kepsek'), async (req, res) => {
    try {
      const list = await prisma.ppdbRegistration.findMany({ orderBy: { createdAt: 'desc' } });
      res.json(list.map(decodePpdbRecord));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // SIA Pull / Import: preview & import accepted PPDB registrants into Siswa
  const resolveAcceptedPpdbCandidatesPrisma = async () => {
    const hasRemoteBridge = Boolean(process.env.PORTAL_BRIDGE_URL && String(process.env.PORTAL_BRIDGE_URL).trim());
    if (hasRemoteBridge) {
      const bridgeRes = await fetchAcceptedPpdbFromPortal();
      if (!bridgeRes.success) {
        return {
          success: false,
          source: 'bridge',
          statusCode: 502,
          error: bridgeRes.error || 'Gagal mengambil data PPDB dari Web Profil.',
        };
      }
      return {
        success: true,
        source: 'bridge',
        data: bridgeRes.data || [],
        summary: bridgeRes.summary || null,
      };
    }

    const rows = await prisma.ppdbRegistration.findMany({ orderBy: { createdAt: 'desc' } });
    const accepted = rows
      .filter((r) => r.status === 'Diterima')
      .map(toBridgeAcceptedPpdbDto)
      .filter(Boolean);
    return {
      success: true,
      source: 'local',
      data: accepted,
      summary: {
        total: rows.length,
        pending: rows.filter((r) => r.status === 'Menunggu Verifikasi').length,
        accepted: accepted.length,
        waitlist: rows.filter((r) => r.status === 'Cadangan').length,
        rejected: rows.filter((r) => r.status === 'Ditolak').length,
      },
    };
  };

  const isCandidateAlreadyStudent = (candidate, existingStudents) => {
    const candReg = String(candidate.regNumber || '').trim();
    const candName = String(candidate.name || '').trim().toLowerCase();
    const candPhone = normalizeIndonesianPhone(candidate.phoneStudent || '') || String(candidate.phoneStudent || '').trim();
    return existingStudents.some((s) => {
      if (candReg && s.nomor && String(s.nomor).trim() === candReg) return true;
      const stuName = String(s.name || '').trim().toLowerCase();
      const stuPhone = normalizeIndonesianPhone(s.phone || '') || String(s.phone || '').trim();
      return Boolean(candName && candPhone && stuName === candName && stuPhone === candPhone);
    });
  };

  router.get('/ppdb/bridge-candidates', requireRole('admin', 'staff'), async (req, res) => {
    try {
      const resolved = await resolveAcceptedPpdbCandidatesPrisma();
      if (!resolved.success) {
        return res.status(resolved.statusCode || 502).json({
          success: false,
          source: resolved.source,
          error: resolved.error,
        });
      }
      const existingStudents = await prisma.siswa.findMany({
        select: { id: true, name: true, nomor: true, phone: true },
      });
      const enriched = resolved.data.map((c) => ({
        ...c,
        alreadyImported: isCandidateAlreadyStudent(c, existingStudents),
      }));
      return res.json({
        success: true,
        source: resolved.source,
        data: enriched,
        summary: resolved.summary,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/ppdb/bridge-import', requireRole('admin'), async (req, res) => {
    try {
      const resolved = await resolveAcceptedPpdbCandidatesPrisma();
      if (!resolved.success) {
        return res.status(resolved.statusCode || 502).json({
          success: false,
          source: resolved.source,
          error: resolved.error,
        });
      }

      const requestedIds = Array.isArray(req.body?.candidateIds)
        ? new Set(req.body.candidateIds.map((v) => String(v || '').trim()).filter(Boolean))
        : null;

      const existingStudents = await prisma.siswa.findMany({
        select: { id: true, name: true, nomor: true, phone: true },
      });

      const targets =
        requestedIds && requestedIds.size > 0
          ? resolved.data.filter((c) => requestedIds.has(String(c.id)) || requestedIds.has(String(c.regNumber)))
          : resolved.data;

      const importedNames = [];
      let skippedCount = 0;

      for (const candidate of targets) {
        if (isCandidateAlreadyStudent(candidate, existingStudents)) {
          skippedCount++;
          continue;
        }
        const safeNomor = candidate.regNumber ? String(candidate.regNumber).trim().slice(0, 60) : null;
        const created = await prisma.siswa.create({
          data: {
            nomor: safeNomor,
            name: String(candidate.name || '').trim().slice(0, 120),
            gender: candidate.gender === 'P' ? 'P' : 'L',
            status: 'aktif',
            phone: candidate.phoneStudent ? String(candidate.phoneStudent).slice(0, 30) : null,
            phone_parent: candidate.phoneParent ? String(candidate.phoneParent).slice(0, 30) : null,
            alamat: candidate.address ? String(candidate.address).slice(0, 260) : null,
            sekolah_asal: candidate.schoolOrigin ? String(candidate.schoolOrigin).slice(0, 120) : null,
          },
        });
        existingStudents.push({ id: created.id, name: created.name, nomor: created.nomor, phone: created.phone });
        importedNames.push(created.name);
      }

      await logAudit(req, {
        action: 'PPDB_BRIDGE_IMPORT',
        target: `${importedNames.length} calon siswa diimpor (${resolved.source})`,
        detail: { source: resolved.source, importedCount: importedNames.length, skippedCount },
      });

      return res.json({
        success: true,
        source: resolved.source,
        importedCount: importedNames.length,
        skippedCount,
        importedNames,
        message:
          importedNames.length > 0
            ? `${importedNames.length} calon siswa berstatus Diterima berhasil ditarik ke Data Siswa.`
            : 'Semua calon siswa terpilih sudah ada di Data Siswa.',
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Admin / Staff permanent reprint packet endpoint (never expires for authenticated staff)
  router.get('/ppdb/:id/packet', requireRole('admin', 'staff', 'kepsek'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const record = await prisma.ppdbRegistration.findUnique({ where: { id: req.params.id } });
      if (!record) {
        return res.status(404).json({ success: false, error: 'Data pendaftar tidak ditemukan.' });
      }
      const cfg = await loadPpdbConfig();
      const decoded = decodePpdbRecord(record);
      const { token: packetToken, expiresAt: packetExpiresAt } = signPpdbPacketToken(record.id);
      res.json({
        success: true,
        isCopy: true,
        data: decoded,
        packetToken,
        packetExpiresAt,
        feeBreakdown: getFeeBreakdownForMajor(cfg, decoded.majorChoice),
        ppdbMeta: buildPpdbMeta(cfg),
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/ppdb/:id/status', requireRole('admin', 'staff'), async (req, res) => {
    try {
      const existing = await prisma.ppdbRegistration.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Data pendaftar tidak ditemukan.' });
      }
      const decodedExisting = decodePpdbRecord(existing);
      const { status, notes } = req.body || {};
      if (!VALID_PPDB_STATUSES.has(status)) {
        return res.status(400).json({ success: false, error: 'Status verifikasi PPDB tidak valid.' });
      }
      const nextNotes =
        notes !== undefined
          ? encodePpdbNotesWithSource(notes, decodedExisting.source)
          : existing.notes;
      const updated = await prisma.ppdbRegistration.update({
        where: { id: req.params.id },
        data: { status, notes: nextNotes },
      });
      res.json({
        success: true,
        data: decodePpdbRecord(updated),
        message: `Status pendaftar diperbarui menjadi "${status}".`,
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Admin / Staff quick correction edit (name, major, school, WA, status, notes)
  router.put('/ppdb/:id', requireRole('admin', 'staff'), async (req, res) => {
    try {
      const existing = await prisma.ppdbRegistration.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Data pendaftar tidak ditemukan.' });
      }
      const decodedExisting = decodePpdbRecord(existing);
      const body = req.body || {};
      const nextStatus =
        body.status !== undefined && VALID_PPDB_STATUSES.has(body.status)
          ? body.status
          : existing.status;

      const updateData = {
        status: nextStatus,
        notes:
          body.notes !== undefined
            ? encodePpdbNotesWithSource(body.notes, decodedExisting.source)
            : existing.notes,
      };
      if (body.name !== undefined && String(body.name).trim().length >= 3) {
        updateData.name = String(body.name).trim().slice(0, 100);
      }
      if (body.gender !== undefined) {
        updateData.gender = String(body.gender).toUpperCase() === 'P' ? 'P' : 'L';
      }
      if (body.schoolOrigin !== undefined && String(body.schoolOrigin).trim().length >= 2) {
        updateData.schoolOrigin = String(body.schoolOrigin).trim().slice(0, 120);
      }
      if (body.majorChoice !== undefined) {
        updateData.majorChoice = normalizeMajorCode(body.majorChoice);
      }
      if (body.track !== undefined) {
        updateData.track = normalizeTrack(body.track);
      }
      if (body.phoneStudent !== undefined && String(body.phoneStudent).trim()) {
        updateData.phoneStudent = normalizeIndonesianPhone(body.phoneStudent) || existing.phoneStudent;
      }
      if (body.phoneParent !== undefined) {
        const cleanParent = String(body.phoneParent).trim();
        updateData.phoneParent = cleanParent && cleanParent !== '-'
          ? (normalizeIndonesianPhone(cleanParent) || cleanParent)
          : '-';
      }
      if (body.address !== undefined && String(body.address).trim().length >= 3) {
        updateData.address = String(body.address).trim().slice(0, 260);
      }
      if (body.nisn !== undefined) {
        updateData.nisn = String(body.nisn || '').trim().slice(0, 20) || null;
      }

      const updated = await prisma.ppdbRegistration.update({
        where: { id: req.params.id },
        data: updateData,
      });
      const decoded = decodePpdbRecord(updated);
      await logAudit(req, {
        action: 'PPDB_RECORD_UPDATE',
        target: `${decoded.name} (${decoded.regNumber})`,
        detail: { status: decoded.status, majorChoice: decoded.majorChoice },
      });
      res.json({
        success: true,
        data: decoded,
        message: 'Data pendaftar PPDB berhasil diperbarui.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/ppdb/:id', requireRole('admin'), async (req, res) => {
    try {
      await prisma.ppdbRegistration.delete({ where: { id: req.params.id } });
      res.json({ success: true, message: 'Data pendaftar PPDB berhasil dihapus.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 11. DASHBOARD AGGREGATED STATS (Protected & Resilient)
  // Static school counts cached for 60s per Jakarta date so frequent
  // attendance polling only hits 2 fast indexed attendance queries.
  // ==========================================
  const DASHBOARD_STATIC_TTL_MS = 60 * 1000;
  let dashboardStaticCache = { dateStr: null, expiresAt: 0, value: null };

  router.get('/dashboard/stats', requireRole('admin', 'guru', 'staff', 'kepsek'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const { dateStr, dayName, dayStartUtc, nextDayStartUtc } = getJakartaDateContext(new Date());
      const forceRefresh = req.query.force === '1' || req.query.force === 'true';

      const loadTodayTeacherAttendance = async () => {
        try {
          const rows = await prisma.absensiGuru.findMany({
            where: { tanggal: { gte: dayStartUtc, lt: nextDayStartUtc } },
            select: {
              id: true,
              guruId: true,
              tanggal: true,
              status: true,
              sumber: true,
              jamMasuk: true,
              jamPulang: true,
              jarakMeter: true,
              createdAt: true,
              guru: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
          });
          if (rows.length > 0) return rows;
        } catch (err) {
          console.warn('Dashboard Prisma absensiGuru range query fallback:', err.message);
        }
        // Parameterized SQL fallback: handles Postgres DATE/TIMESTAMPTZ timezone offsets cleanly
        try {
          const rawRows = await prisma.$queryRaw`
            SELECT a."id", a."guruId", a."tanggal", a."status", a."sumber",
                   a."jamMasuk", a."jamPulang", a."jarakMeter", a."createdAt",
                   g."name" AS "guruName"
            FROM "AbsensiGuru" a
            LEFT JOIN "Guru" g ON g."id" = a."guruId"
            WHERE a."tanggal"::date = ${dateStr}::date
               OR (a."tanggal" AT TIME ZONE 'Asia/Jakarta')::date = ${dateStr}::date
            ORDER BY a."createdAt" DESC
          `;
          return Array.isArray(rawRows) ? rawRows : [];
        } catch (sqlErr) {
          console.warn('Dashboard SQL absensiGuru fallback error:', sqlErr.message);
          return [];
        }
      };

      const loadTodayStudentAttendance = async () => {
        try {
          const rows = await prisma.absensi.findMany({
            where: { date: { gte: dayStartUtc, lt: nextDayStartUtc } },
            select: {
              id: true,
              studentId: true,
              date: true,
              statusPagi: true,
              statusSore: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          });
          if (rows.length > 0) return rows;
        } catch (err) {
          console.warn('Dashboard Prisma absensi range query fallback:', err.message);
        }
        try {
          const rawRows = await prisma.$queryRaw`
            SELECT "id", "studentId", "date", "statusPagi", "statusSore", "createdAt"
            FROM "Absensi"
            WHERE "date"::date = ${dateStr}::date
               OR ("date" AT TIME ZONE 'Asia/Jakarta')::date = ${dateStr}::date
            ORDER BY "createdAt" DESC
          `;
          return Array.isArray(rawRows) ? rawRows : [];
        } catch (sqlErr) {
          console.warn('Dashboard SQL absensi fallback error:', sqlErr.message);
          return [];
        }
      };

      const loadStaticSummary = async () => {
        const nowMs = Date.now();
        if (
          !forceRefresh &&
          dashboardStaticCache.value &&
          dashboardStaticCache.dateStr === dateStr &&
          dashboardStaticCache.expiresAt > nowMs
        ) {
          return dashboardStaticCache.value;
        }

        const [
          totalStudents,
          totalTeachers,
          totalClasses,
          activeYear,
          todaySchedules,
          dbNews,
          pendingPpdb,
          totalPpdb,
          totalUsers,
        ] = await Promise.all([
          prisma.siswa.count({ where: { status: 'aktif' } }).catch(() => prisma.siswa.count().catch(() => 0)),
          prisma.guru.count().catch(() => 0),
          prisma.kelas.count().catch(() => 0),
          resolveActiveTahunAjar().catch(() => null),
          prisma.jadwal
            .findMany({
              where: { day: dayName },
              include: { subject: { select: { nama: true } }, teacher: { select: { name: true } } },
              orderBy: { jamKe: 'asc' },
            })
            .catch(() => []),
          prisma.berita.findMany({ orderBy: { date: 'desc' }, take: 3 }).catch(() => []),
          prisma.ppdbRegistration.count({ where: { status: 'Menunggu Verifikasi' } }).catch(() => 0),
          prisma.ppdbRegistration.count().catch(() => 0),
          prisma.user.count().catch(() => 0),
        ]);

        const upcomingEvents =
          dbNews.length > 0
            ? dbNews.map((b) => ({
                ...b,
                date: b.date instanceof Date ? b.date.toISOString().split('T')[0] : String(b.date || ''),
              }))
            : MOCK_NEWS.slice(0, 3);

        const summary = {
          totalStudents,
          totalTeachers,
          totalClasses,
          activeAcademicYear: activeYear ? `${activeYear.nama} Smt ${activeYear.semester}` : '-',
          todayScheduleCount: todaySchedules.length,
          upcomingEvents,
          pendingPpdb,
          totalPpdb,
          totalUsers,
          todaySchedule: todaySchedules.slice(0, 5).map((s) => ({
            id: s.id,
            day: s.day,
            time: s.time,
            jamKe: s.jamKe,
            subject: s.subject?.nama || '-',
            teacher: s.teacher?.name || '-',
            class: s.className,
            room: s.room || '-',
          })),
        };

        dashboardStaticCache = {
          dateStr,
          expiresAt: nowMs + DASHBOARD_STATIC_TTL_MS,
          value: summary,
        };
        return summary;
      };

      const [staticSummary, guruAbsen, siswaAbsen] = await Promise.all([
        loadStaticSummary(),
        loadTodayTeacherAttendance(),
        loadTodayStudentAttendance(),
      ]);

      const { summary: teacherAttendanceToday, recentCheckIns: recentTeacherAttendance } =
        aggregateTeacherAttendanceToday(guruAbsen, staticSummary.totalTeachers);
      const studentAttendanceToday = aggregateStudentAttendanceToday(siswaAbsen);

      res.json({
        today: dayName,
        todayDate: dateStr,
        syncedAt: new Date().toISOString(),
        totalStudents: staticSummary.totalStudents,
        totalTeachers: staticSummary.totalTeachers,
        totalClasses: staticSummary.totalClasses,
        todayScheduleCount: staticSummary.todayScheduleCount,
        activeAcademicYear: staticSummary.activeAcademicYear,
        teacherAttendanceToday,
        recentTeacherAttendance,
        studentAttendanceToday,
        upcomingEvents: staticSummary.upcomingEvents,
        todayDuty: [],
        pendingPpdb: staticSummary.pendingPpdb,
        ppdbPendingCount: staticSummary.pendingPpdb,
        totalPpdb: staticSummary.totalPpdb,
        totalUsers: staticSummary.totalUsers,
        todaySchedule: staticSummary.todaySchedule,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.use(createBridgeRouter({ prisma, logAudit }));

  return router;
}
