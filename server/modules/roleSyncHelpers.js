/* ============================================================
   roleSyncHelpers.js — Shared Multi-Role & Teaching Assignment
   helpers for Prisma routes (with graceful schema self-healing
   for existing databases before prisma db push).
   ============================================================ */

import crypto from 'crypto';
import {
  buildUserCapabilities,
  normalizeRole,
  normalizeTeachingAssignments,
  resolveFunctionalRoles,
} from '../authUtils.js';

export const USER_SAFE_LEGACY_SELECT = {
  id: true,
  username: true,
  password: true,
  name: true,
  role: true,
  teacherId: true,
  studentId: true,
  createdAt: true,
  updatedAt: true,
};

let ensuredMultiRoleSchema = false;

export function isMissingSchemaError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  return (
    code === 'P2021' ||
    code === 'P2022' ||
    msg.includes('does not exist') ||
    msg.includes('PenugasanMengajar') ||
    msg.includes('column "roles"') ||
    msg.includes('isPiket') ||
    msg.includes('isActive') ||
    msg.includes('tokenVersion')
  );
}

/**
 * Self-heal PostgreSQL schema if newer User/Multi-Role/AbsensiGuru columns
 * have not yet been pushed to Supabase via `prisma db push`.
 */
export async function ensureMultiRoleSchemaPrisma(prisma) {
  if (ensuredMultiRoleSchema || !prisma) return;
  try {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User"
      ADD COLUMN IF NOT EXISTS "roles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      ADD COLUMN IF NOT EXISTS "isPiket" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS "teacherId" TEXT,
      ADD COLUMN IF NOT EXISTS "studentId" TEXT;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PenugasanMengajar" (
        "id" TEXT NOT NULL,
        "teacherId" TEXT NOT NULL,
        "subjectId" TEXT NOT NULL,
        "kelasId" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PenugasanMengajar_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "PenugasanMengajar_teacherId_subjectId_kelasId_key"
      ON "PenugasanMengajar"("teacherId", "subjectId", "kelasId");
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "AbsensiGuru"
      ADD COLUMN IF NOT EXISTS "tahunAjarId" TEXT,
      ADD COLUMN IF NOT EXISTS "recordedByUserId" TEXT;
    `).catch(() => {});
    ensuredMultiRoleSchema = true;
  } catch (err) {
    console.warn('[MultiRole] Schema ensure notice:', err.message);
  }
}

export async function findUserSafelyPrisma(prisma, where, { insensitiveUsername = null } = {}) {
  const runFull = async () => {
    let user = await prisma.user.findUnique({ where });
    if (!user && insensitiveUsername) {
      user = await prisma.user.findFirst({
        where: { username: { equals: insensitiveUsername, mode: 'insensitive' } },
      }).catch(() => null);
    }
    return user;
  };

  try {
    return await runFull();
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    await ensureMultiRoleSchemaPrisma(prisma);
    try {
      return await runFull();
    } catch (retryErr) {
      if (!isMissingSchemaError(retryErr)) throw retryErr;
      let user = await prisma.user.findUnique({ where, select: USER_SAFE_LEGACY_SELECT });
      if (!user && insensitiveUsername) {
        user = await prisma.user.findFirst({
          where: { username: { equals: insensitiveUsername, mode: 'insensitive' } },
          select: USER_SAFE_LEGACY_SELECT,
        }).catch(() => null);
      }
      return user
        ? { ...user, roles: [], isPiket: false, isActive: true, tokenVersion: 1 }
        : null;
    }
  }
}

export async function loadTeacherAssignmentsPrisma(prisma, teacherId) {
  if (!teacherId) return [];
  try {
    const rows = await prisma.penugasanMengajar.findMany({
      where: { teacherId },
      include: {
        subject: { select: { id: true, nama: true } },
        kelas: { select: { id: true, name: true } },
      },
      orderBy: [{ subject: { nama: 'asc' } }, { kelas: { name: 'asc' } }],
    });
    return normalizeTeachingAssignments(
      rows.map(r => ({
        subjectId: r.subjectId,
        subjectName: r.subject?.nama || null,
        kelasId: r.kelasId,
        className: r.kelas?.name || null,
      }))
    );
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.warn('[MultiRole] loadTeacherAssignmentsPrisma notice:', err.message);
      return [];
    }
    // Graceful fallback: derive distinct pairs from existing Jadwal rows
    try {
      const scheds = await prisma.jadwal.findMany({
        where: { teacherId, kelasId: { not: null } },
        include: {
          subject: { select: { id: true, nama: true } },
          kelas: { select: { id: true, name: true } },
        },
      });
      return normalizeTeachingAssignments(
        scheds.map(s => ({
          subjectId: s.subjectId,
          subjectName: s.subject?.nama || null,
          kelasId: s.kelasId,
          className: s.kelas?.name || s.className || null,
        }))
      );
    } catch {
      return [];
    }
  }
}

export async function buildSafeAuthUserPrisma(prisma, user) {
  if (!user) return null;
  const [homeroomClasses, teachingAssignments] = user.teacherId
    ? await Promise.all([
        prisma.kelas.findMany({
          where: { teacherId: user.teacherId },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        }).catch(() => []),
        loadTeacherAssignmentsPrisma(prisma, user.teacherId),
      ])
    : [[], []];

  const normalizedRole = normalizeRole(user.role);
  const roles = resolveFunctionalRoles(
    { role: normalizedRole, roles: user.roles, isPiket: user.isPiket },
    homeroomClasses,
    teachingAssignments
  );
  const isPiket = roles.includes('guru_piket');

  const baseUser = {
    id: user.id,
    username: user.username,
    name: user.name,
    role: normalizedRole,
    roles,
    isPiket,
    isActive: user.isActive !== false,
    tokenVersion: Number(user.tokenVersion) || 1,
    teacherId: user.teacherId || null,
    studentId: user.studentId || null,
    homeroomClasses,
    teachingAssignments,
  };

  return {
    ...baseUser,
    capabilities: buildUserCapabilities(baseUser, homeroomClasses, teachingAssignments),
  };
}

/**
 * Sync Kelas.teacherId atomically when Admin assigns/revokes the Wali Kelas role.
 */
export async function syncTeacherHomeroomPrisma(prisma, { teacherId, wantsWaliRole, homeroomClassIds }) {
  if (!teacherId) return;
  if (!wantsWaliRole) {
    await prisma.kelas.updateMany({
      where: { teacherId },
      data: { teacherId: null },
    });
    return;
  }
  if (!Array.isArray(homeroomClassIds)) return;

  const cleanIds = [...new Set(homeroomClassIds.map(id => String(id).trim()).filter(Boolean))];
  await prisma.$transaction([
    prisma.kelas.updateMany({
      where: {
        teacherId,
        ...(cleanIds.length > 0 ? { id: { notIn: cleanIds } } : {}),
      },
      data: { teacherId: null },
    }),
    ...(cleanIds.length > 0
      ? [
          prisma.kelas.updateMany({
            where: { id: { in: cleanIds } },
            data: { teacherId },
          }),
        ]
      : []),
  ]);
}

/**
 * Sync PenugasanMengajar (teacherId + subjectId + kelasId) rows for a teacher.
 */
export async function syncTeacherAssignmentsPrisma(prisma, { teacherId, teachingAssignments }) {
  if (!teacherId || !Array.isArray(teachingAssignments)) return;
  const normalized = normalizeTeachingAssignments(teachingAssignments);

  const runSync = async () => {
    await prisma.$transaction([
      prisma.penugasanMengajar.deleteMany({ where: { teacherId } }),
      ...(normalized.length > 0
        ? [
            prisma.penugasanMengajar.createMany({
              data: normalized.map(a => ({
                id: crypto.randomUUID(),
                teacherId,
                subjectId: a.subjectId,
                kelasId: a.kelasId,
              })),
              skipDuplicates: true,
            }),
          ]
        : []),
    ]);
  };

  try {
    await runSync();
  } catch (err) {
    if (isMissingSchemaError(err)) {
      await ensureMultiRoleSchemaPrisma(prisma);
      await runSync();
    } else {
      throw err;
    }
  }
}
