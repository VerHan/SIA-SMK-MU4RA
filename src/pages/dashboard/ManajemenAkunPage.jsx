/* ============================================================
   ManajemenAkunPage — CRUD Akun Pengguna & Multi-Role SIA (Admin Only)
   Mendukung 4 Role Fungsional Inti (Kepsek, Piket, Wali Kelas, Guru Mapel)
   serta Penugasan Mengajar (Mata Pelajaran + Kelas) & Penetapan Wali Kelas.
   ============================================================ */

import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getUsers,
  addUser,
  updateUser,
  deleteUser,
  revokeUserSessions,
  getTeachers,
  getStudents,
  getClasses,
  getSubjects,
  getSchedule,
} from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import {
  ROLE_LABELS,
  USER_ROLES,
  FUNCTIONAL_ROLES,
  FUNCTIONAL_ROLE_META,
  FUNCTIONAL_ROLE_LIST,
} from '../../config/constants';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Toast from '../../components/ui/Toast';

const ACCOUNT_TYPE_OPTIONS = [
  { value: USER_ROLES.GURU, label: ROLE_LABELS[USER_ROLES.GURU], color: '#2563EB' },
  { value: USER_ROLES.ADMIN, label: ROLE_LABELS[USER_ROLES.ADMIN], color: '#DC2626' },
  { value: USER_ROLES.STAFF, label: ROLE_LABELS[USER_ROLES.STAFF], color: '#0284C7' },
  { value: USER_ROLES.KEPSEK, label: ROLE_LABELS[USER_ROLES.KEPSEK], color: '#D97706' },
  { value: USER_ROLES.WALI_MURID, label: ROLE_LABELS[USER_ROLES.WALI_MURID], color: '#059669' },
];

const MULTI_ROLE_ACCOUNT_TYPES = [USER_ROLES.GURU, USER_ROLES.KEPSEK, USER_ROLES.STAFF];

const getAccountTypeMeta = (role) =>
  ACCOUNT_TYPE_OPTIONS.find(r => r.value === role) || { label: role, color: '#64748B' };

const EMPTY_FORM = {
  name: '',
  username: '',
  password: '',
  role: USER_ROLES.GURU,
  roles: [FUNCTIONAL_ROLES.GURU_MAPEL],
  isActive: true,
  teacherId: '',
  studentId: '',
  homeroomClassIds: [],
  subjectRows: [], // [{ subjectId: string, kelasIds: string[] }]
};

const cardStyle = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-xl)',
};

const inputStyle = {
  width: '100%',
  padding: '0.625rem 0.875rem',
  borderRadius: 'var(--radius-lg)',
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
  fontSize: 'var(--font-size-sm)',
};

const labelStyle = {
  display: 'block',
  fontSize: 'var(--font-size-xs)',
  fontWeight: 'var(--font-weight-semibold)',
  color: 'var(--color-text-secondary)',
  marginBottom: '6px',
};

/** Group flat teachingAssignments [{ subjectId, kelasId }] into editable rows by subjectId */
function groupAssignmentsToRows(assignments = []) {
  const map = new Map();
  for (const item of assignments) {
    if (!item?.subjectId || !item?.kelasId) continue;
    const key = String(item.subjectId);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(String(item.kelasId));
  }
  return Array.from(map.entries()).map(([subjectId, kelasSet]) => ({
    subjectId,
    kelasIds: Array.from(kelasSet),
  }));
}

/** Flatten subjectRows [{ subjectId, kelasIds }] into unique [{ subjectId, kelasId }] */
function flattenRowsToAssignments(rows = []) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (!row?.subjectId || !Array.isArray(row.kelasIds)) continue;
    for (const kelasId of row.kelasIds) {
      if (!kelasId) continue;
      const key = `${row.subjectId}::${kelasId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ subjectId: String(row.subjectId), kelasId: String(kelasId) });
    }
  }
  return out;
}

/** Resolve displayable functional roles from an account object */
function getAccountFunctionalRoles(account) {
  if (Array.isArray(account.roles) && account.roles.length > 0) {
    return account.roles;
  }
  const derived = [];
  if (account.role === USER_ROLES.KEPSEK) derived.push(FUNCTIONAL_ROLES.KEPSEK);
  if (account.isPiket) derived.push(FUNCTIONAL_ROLES.GURU_PIKET);
  if (Array.isArray(account.homeroomClasses) && account.homeroomClasses.length > 0) {
    derived.push(FUNCTIONAL_ROLES.WALI_KELAS);
  }
  if (account.role === USER_ROLES.GURU) derived.push(FUNCTIONAL_ROLES.GURU_MAPEL);
  return derived;
}

export default function ManajemenAkunPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [toast, setToast] = useState(null);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: getUsers,
  });

  const { data: teachers = [] } = useQuery({
    queryKey: ['teachers-list'],
    queryFn: getTeachers,
  });

  const { data: students = [] } = useQuery({
    queryKey: ['students-list'],
    queryFn: () => getStudents(),
  });

  const { data: classes = [] } = useQuery({
    queryKey: ['classes-list'],
    queryFn: getClasses,
  });

  const { data: subjects = [] } = useQuery({
    queryKey: ['subjects-list'],
    queryFn: getSubjects,
  });

  const { data: allSchedules = [] } = useQuery({
    queryKey: ['schedules-all'],
    queryFn: () => getSchedule(),
    staleTime: 2 * 60 * 1000,
  });

  const saveMutation = useMutation({
    mutationFn: async (payload) => {
      if (editingUser) {
        return updateUser(editingUser.id, payload);
      }
      return addUser(payload);
    },
    onSuccess: (res) => {
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ['users'] });
        queryClient.invalidateQueries({ queryKey: ['classes-list'] });
        queryClient.invalidateQueries({ queryKey: ['homeroom-monitoring'] });
        setIsModalOpen(false);
        setEditingUser(null);
        setFormData(EMPTY_FORM);
        setToast({ message: res.message || 'Akun dan hak akses berhasil disimpan.', type: 'success' });
      } else {
        setToast({ message: res.error || 'Gagal menyimpan akun.', type: 'error' });
      }
    },
    onError: () => {
      setToast({ message: 'Terjadi kesalahan saat menyimpan akun.', type: 'error' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteUser(id),
    onSuccess: (res) => {
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ['users'] });
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
        setDeleteTarget(null);
        setToast({ message: res.message || 'Akun berhasil dihapus.', type: 'success' });
      } else {
        setToast({ message: res.error || 'Gagal menghapus akun.', type: 'error' });
      }
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id) => revokeUserSessions(id),
    onSuccess: (res) => {
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ['users'] });
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
        setRevokeTarget(null);
        setToast({ message: res.message || 'Semua sesi aktif akun telah diputus.', type: 'success' });
      } else {
        setToast({ message: res.error || 'Gagal memutus sesi akun.', type: 'error' });
      }
    },
  });

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(u => {
      const fRoles = getAccountFunctionalRoles(u);
      let matchRole = true;
      if (roleFilter.startsWith('func:')) {
        const targetFunc = roleFilter.replace('func:', '');
        matchRole = fRoles.includes(targetFunc);
      } else if (roleFilter !== 'all') {
        matchRole = u.role === roleFilter;
      }
      const matchQuery = !q
        || (u.name || '').toLowerCase().includes(q)
        || (u.username || '').toLowerCase().includes(q);
      return matchRole && matchQuery;
    });
  }, [users, search, roleFilter]);

  const roleCounts = useMemo(() => {
    let kepsek = 0;
    let piket = 0;
    let wali = 0;
    let mapel = 0;
    for (const u of users) {
      const fRoles = getAccountFunctionalRoles(u);
      if (fRoles.includes(FUNCTIONAL_ROLES.KEPSEK)) kepsek += 1;
      if (fRoles.includes(FUNCTIONAL_ROLES.GURU_PIKET)) piket += 1;
      if (fRoles.includes(FUNCTIONAL_ROLES.WALI_KELAS)) wali += 1;
      if (fRoles.includes(FUNCTIONAL_ROLES.GURU_MAPEL)) mapel += 1;
    }
    return { total: users.length, kepsek, piket, wali, mapel };
  }, [users]);

  const isMultiRoleAccount = MULTI_ROLE_ACCOUNT_TYPES.includes(formData.role);
  const hasWaliRole = formData.roles.includes(FUNCTIONAL_ROLES.WALI_KELAS);
  const hasMapelRole = formData.roles.includes(FUNCTIONAL_ROLES.GURU_MAPEL);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormData(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const openEditModal = (account) => {
    setEditingUser(account);
    const derivedRoles = getAccountFunctionalRoles(account);
    const homeroomIds = Array.isArray(account.homeroomClasses)
      ? account.homeroomClasses.map(c => String(c.id))
      : [];
    const subjectRows = groupAssignmentsToRows(account.teachingAssignments || []);

    setFormData({
      name: account.name || '',
      username: account.username || '',
      password: '',
      role: account.role || USER_ROLES.GURU,
      roles: MULTI_ROLE_ACCOUNT_TYPES.includes(account.role) ? derivedRoles : [],
      isActive: account.isActive !== false,
      teacherId: account.teacherId || '',
      studentId: account.studentId || '',
      homeroomClassIds: homeroomIds,
      subjectRows,
    });
    setIsModalOpen(true);
  };

  const handleAccountTypeChange = (nextRole) => {
    setFormData(prev => {
      let nextRoles = prev.roles;
      if (nextRole === USER_ROLES.KEPSEK) {
        nextRoles = prev.roles.includes(FUNCTIONAL_ROLES.KEPSEK)
          ? prev.roles
          : [...prev.roles, FUNCTIONAL_ROLES.KEPSEK];
      } else if (nextRole === USER_ROLES.GURU && prev.roles.length === 0) {
        nextRoles = [FUNCTIONAL_ROLES.GURU_MAPEL];
      } else if (!MULTI_ROLE_ACCOUNT_TYPES.includes(nextRole)) {
        nextRoles = [];
      }
      return { ...prev, role: nextRole, roles: nextRoles };
    });
  };

  const toggleFunctionalRole = (roleKey) => {
    setFormData(prev => {
      const exists = prev.roles.includes(roleKey);
      const nextRoles = exists
        ? prev.roles.filter(r => r !== roleKey)
        : [...prev.roles, roleKey];

      let nextSubjectRows = prev.subjectRows;
      if (!exists && roleKey === FUNCTIONAL_ROLES.GURU_MAPEL && prev.subjectRows.length === 0 && subjects.length > 0) {
        nextSubjectRows = [{ subjectId: String(subjects[0].id), kelasIds: [] }];
      }

      return {
        ...prev,
        roles: nextRoles,
        homeroomClassIds: roleKey === FUNCTIONAL_ROLES.WALI_KELAS && exists ? [] : prev.homeroomClassIds,
        subjectRows: nextSubjectRows,
      };
    });
  };

  const handleTeacherChange = (nextTeacherId) => {
    setFormData(prev => {
      const selectedTeacher = teachers.find(t => String(t.id) === String(nextTeacherId));
      const autoHomeroom = classes
        .filter(c => c.teacherId && String(c.teacherId) === String(nextTeacherId))
        .map(c => String(c.id));

      return {
        ...prev,
        teacherId: nextTeacherId,
        name: prev.name || selectedTeacher?.name || '',
        homeroomClassIds: prev.roles.includes(FUNCTIONAL_ROLES.WALI_KELAS)
          ? (prev.homeroomClassIds.length > 0 ? prev.homeroomClassIds : autoHomeroom)
          : prev.homeroomClassIds,
      };
    });
  };

  const toggleHomeroomClass = (kelasId) => {
    const strId = String(kelasId);
    setFormData(prev => {
      const exists = prev.homeroomClassIds.includes(strId);
      return {
        ...prev,
        homeroomClassIds: exists
          ? prev.homeroomClassIds.filter(id => id !== strId)
          : [...prev.homeroomClassIds, strId],
      };
    });
  };

  const addSubjectRow = () => {
    const usedIds = new Set(formData.subjectRows.map(r => String(r.subjectId)));
    const firstUnused = subjects.find(s => !usedIds.has(String(s.id))) || subjects[0];
    setFormData(prev => ({
      ...prev,
      subjectRows: [
        ...prev.subjectRows,
        { subjectId: firstUnused ? String(firstUnused.id) : '', kelasIds: [] },
      ],
    }));
  };

  const updateSubjectRowSubject = (rowIndex, nextSubjectId) => {
    setFormData(prev => ({
      ...prev,
      subjectRows: prev.subjectRows.map((row, idx) =>
        idx === rowIndex ? { ...row, subjectId: String(nextSubjectId) } : row
      ),
    }));
  };

  const toggleSubjectRowClass = (rowIndex, kelasId) => {
    const strId = String(kelasId);
    setFormData(prev => ({
      ...prev,
      subjectRows: prev.subjectRows.map((row, idx) => {
        if (idx !== rowIndex) return row;
        const exists = row.kelasIds.includes(strId);
        return {
          ...row,
          kelasIds: exists
            ? row.kelasIds.filter(id => id !== strId)
            : [...row.kelasIds, strId],
        };
      }),
    }));
  };

  const removeSubjectRow = (rowIndex) => {
    setFormData(prev => ({
      ...prev,
      subjectRows: prev.subjectRows.filter((_, idx) => idx !== rowIndex),
    }));
  };

  const handleImportFromSchedule = () => {
    if (!formData.teacherId) {
      setToast({ message: 'Pilih Data Guru terlebih dahulu agar sistem bisa menarik jadwalnya.', type: 'error' });
      return;
    }
    const selectedTeacher = teachers.find(t => String(t.id) === String(formData.teacherId));
    const teacherNameLower = (selectedTeacher?.name || '').trim().toLowerCase();

    const matched = allSchedules.filter(s => {
      if (s.teacherId && String(s.teacherId) === String(formData.teacherId)) return true;
      if (teacherNameLower && (s.teacher || '').trim().toLowerCase() === teacherNameLower) return true;
      return false;
    });

    if (matched.length === 0) {
      setToast({ message: 'Belum ada jadwal mengajar untuk guru ini di Manajemen Jadwal.', type: 'info' });
      return;
    }

    const pairs = [];
    for (const sch of matched) {
      const subObj = subjects.find(
        sub => (sch.subjectId && String(sub.id) === String(sch.subjectId))
          || (sub.nama || sub.name || '').trim().toLowerCase() === (sch.subject || '').trim().toLowerCase()
      );
      const clsObj = classes.find(
        c => (sch.kelasId && String(c.id) === String(sch.kelasId))
          || (c.name || '').trim().toLowerCase() === (sch.class || '').trim().toLowerCase()
      );
      if (subObj && clsObj) {
        pairs.push({ subjectId: String(subObj.id), kelasId: String(clsObj.id) });
      }
    }

    if (pairs.length === 0) {
      setToast({ message: 'Jadwal ditemukan, tetapi mapel/kelas belum cocok dengan data master.', type: 'error' });
      return;
    }

    const merged = [
      ...flattenRowsToAssignments(formData.subjectRows),
      ...pairs,
    ];
    const grouped = groupAssignmentsToRows(merged);
    setFormData(prev => ({ ...prev, subjectRows: grouped }));
    setToast({ message: `Berhasil menarik ${pairs.length} pasangan Mapel & Kelas dari jadwal.`, type: 'success' });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.username.trim()) {
      setToast({ message: 'Nama lengkap dan username wajib diisi.', type: 'error' });
      return;
    }
    if (!editingUser && formData.password.length < 6) {
      setToast({ message: 'Password minimal 6 karakter untuk akun baru.', type: 'error' });
      return;
    }
    if (editingUser && formData.password && formData.password.length < 6) {
      setToast({ message: 'Password baru minimal 6 karakter.', type: 'error' });
      return;
    }
    if (formData.role === USER_ROLES.WALI_MURID && !formData.studentId) {
      setToast({ message: 'Akun Wali Murid wajib dihubungkan ke satu data siswa.', type: 'error' });
      return;
    }

    const teachingAssignments = hasMapelRole ? flattenRowsToAssignments(formData.subjectRows) : [];
    const homeroomClassIds = hasWaliRole ? formData.homeroomClassIds : [];

    if (formData.role === USER_ROLES.GURU && formData.roles.length === 0) {
      setToast({ message: 'Pilih minimal 1 peran aktif untuk akun guru.', type: 'error' });
      return;
    }
    if (isMultiRoleAccount && hasWaliRole && !formData.teacherId) {
      setToast({ message: 'Role Wali Kelas wajib dihubungkan ke Data Guru terlebih dahulu.', type: 'error' });
      return;
    }
    if (isMultiRoleAccount && hasWaliRole && homeroomClassIds.length === 0) {
      setToast({ message: 'Pilih minimal 1 kelas binaan untuk role Wali Kelas.', type: 'error' });
      return;
    }
    if (isMultiRoleAccount && teachingAssignments.length > 0 && !formData.teacherId) {
      setToast({ message: 'Penugasan Mapel & Kelas wajib dihubungkan ke Data Guru.', type: 'error' });
      return;
    }

    const payload = {
      name: formData.name.trim(),
      username: formData.username.trim(),
      role: formData.role,
      roles: isMultiRoleAccount ? formData.roles : [],
      isPiket: isMultiRoleAccount ? formData.roles.includes(FUNCTIONAL_ROLES.GURU_PIKET) : false,
      isActive: formData.isActive !== false,
      teacherId: isMultiRoleAccount ? (formData.teacherId || null) : null,
      studentId: formData.role === USER_ROLES.WALI_MURID ? (formData.studentId || null) : null,
      homeroomClassIds: isMultiRoleAccount ? homeroomClassIds : [],
      teachingAssignments: isMultiRoleAccount ? teachingAssignments : [],
    };
    if (formData.password) {
      payload.password = formData.password;
    }
    saveMutation.mutate(payload);
  };

  const renderRoleCell = (account) => {
    const typeMeta = getAccountTypeMeta(account.role);
    const fRoles = MULTI_ROLE_ACCOUNT_TYPES.includes(account.role)
      ? getAccountFunctionalRoles(account)
      : [];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: 'var(--color-text)' }}>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: typeMeta.color, flexShrink: 0 }} />
          <span>{typeMeta.label}</span>
        </div>
        {fRoles.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 10px', fontSize: '11px', color: 'var(--color-text-secondary)' }}>
            {fRoles.map(roleKey => {
              const meta = FUNCTIONAL_ROLE_META[roleKey];
              if (!meta) return null;
              return (
                <span key={roleKey} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600, color: meta.color }}>
                  <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: meta.color }} />
                  {meta.shortLabel}
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderRelationCell = (account) => {
    if (account.studentId) {
      const s = students.find(st => st.id === account.studentId);
      return (
        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
          {s ? `Siswa: ${s.name} (${s.class})` : (account.studentName ? `Siswa: ${account.studentName}` : `ID Siswa: ${account.studentId}`)}
        </div>
      );
    }

    if (!account.teacherId) {
      return <span style={{ color: 'var(--color-text-muted)' }}>—</span>;
    }

    const teacher = teachers.find(g => g.id === account.teacherId);
    const homerooms = Array.isArray(account.homeroomClasses) ? account.homeroomClasses : [];
    const assignments = Array.isArray(account.teachingAssignments) ? account.teachingAssignments : [];

    // Summarize teaching assignments grouped by subject
    const subjectMap = new Map();
    for (const a of assignments) {
      const sName = a.subjectName || subjects.find(s => s.id === a.subjectId)?.nama || 'Mapel';
      const cName = a.kelasName || classes.find(c => c.id === a.kelasId)?.name || 'Kelas';
      if (!subjectMap.has(sName)) subjectMap.set(sName, []);
      subjectMap.get(sName).push(cName);
    }
    const assignmentSummary = Array.from(subjectMap.entries())
      .map(([sub, clsList]) => `${sub} (${clsList.join(', ')})`);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', maxWidth: '300px' }}>
        <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>
          {teacher ? teacher.name : `Guru #${account.teacherId}`}
        </div>
        {homerooms.length > 0 && (
          <div style={{ color: '#059669', fontWeight: 500 }}>
            Wali Kelas: {homerooms.map(c => c.name).join(', ')}
          </div>
        )}
        {assignmentSummary.length > 0 && (
          <div style={{ color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>
            Ampu: {assignmentSummary.slice(0, 2).join(' · ')}
            {assignmentSummary.length > 2 ? ` +${assignmentSummary.length - 2} mapel` : ''}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ animation: 'fadeIn 250ms ease' }}>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-4)', marginBottom: 'var(--space-6)' }}>
        <div>
          <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 'var(--font-weight-bold)', color: 'var(--color-text)', marginBottom: '4px' }}>
            Manajemen Akun & Hak Akses
          </h1>
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
            Atur kombinasi peran akun guru (Kepsek, Piket, Wali Kelas, Guru Mapel), kelas binaan, dan penugasan mapel per kelas.
          </p>
        </div>
        <Button onClick={openCreateModal}>+ Tambah Akun</Button>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 'var(--space-4)', marginBottom: 'var(--space-6)' }}>
        {[
          { label: 'Total Akun', value: roleCounts.total, color: 'var(--color-text)' },
          { label: 'Pengawas / Kepsek', value: roleCounts.kepsek, color: '#D97706' },
          { label: 'Guru Piket', value: roleCounts.piket, color: '#0284C7' },
          { label: 'Wali Kelas', value: roleCounts.wali, color: '#059669' },
          { label: 'Guru Mapel', value: roleCounts.mapel, color: '#4F46E5' },
        ].map((item) => (
          <div key={item.label} style={{ ...cardStyle, padding: 'var(--space-4) var(--space-5)' }}>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: '6px' }}>
              {item.label}
            </div>
            <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: item.color, fontVariantNumeric: 'tabular-nums' }}>
              {isLoading ? '—' : item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filter Toolbar */}
      <div style={{ ...cardStyle, padding: 'var(--space-4)', marginBottom: 'var(--space-5)', display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'center', justifyContent: 'space-between' }}>
        <input
          type="text"
          placeholder="Cari nama atau username..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ ...inputStyle, maxWidth: '300px' }}
        />
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={{ ...inputStyle, width: 'auto', minWidth: '210px' }}
            aria-label="Filter peran"
          >
            <option value="all">Semua Tipe & Peran</option>
            <optgroup label="Peran Fungsional Guru">
              {FUNCTIONAL_ROLE_LIST.map(r => (
                <option key={r.key} value={`func:${r.key}`}>{r.label}</option>
              ))}
            </optgroup>
            <optgroup label="Tipe Akun Utama">
              {ACCOUNT_TYPE_OPTIONS.map(r => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      {/* Accounts Table */}
      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
            <thead>
              <tr style={{ background: 'var(--color-bg)', borderBottom: '1px solid var(--color-border)', textAlign: 'left' }}>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Nama Lengkap</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Username</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Peran Aktif</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Status</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>Penugasan & Relasi</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--color-text-secondary)', textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid var(--color-border-light)' }}>
                    <td colSpan={6} style={{ padding: '16px' }}>
                      <div style={{ height: '18px', borderRadius: '6px', background: 'var(--color-border-light)', width: '70%' }} />
                    </td>
                  </tr>
                ))
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                    Tidak ada akun yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((account) => {
                  const isSelf = currentUser?.id === account.id;
                  const isActive = account.isActive !== false;
                  return (
                    <tr key={account.id} style={{ borderBottom: '1px solid var(--color-border-light)', opacity: isActive ? 1 : 0.65 }}>
                      <td style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--color-text)' }}>
                        {account.name}
                        {isSelf && (
                          <span style={{ marginLeft: '6px', fontSize: '11px', color: 'var(--color-primary)', fontWeight: 600 }}>
                            (Anda)
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '14px 16px', fontFamily: 'monospace', color: 'var(--color-text-secondary)' }}>
                        @{account.username}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        {renderRoleCell(account)}
                      </td>
                      <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: isActive ? '#059669' : '#DC2626' }}>
                          <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: isActive ? '#10B981' : '#EF4444' }} />
                          <span>{isActive ? 'Aktif' : 'Nonaktif'}</span>
                          <span style={{ fontFamily: 'monospace', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                            v{account.tokenVersion || 1}
                          </span>
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        {renderRelationCell(account)}
                      </td>
                      <td style={{ padding: '14px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'nowrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                          <Button variant="secondary" size="xs" onClick={() => openEditModal(account)}>
                            Edit / Role
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={isSelf}
                            title={isSelf ? 'Gunakan menu Ganti Password untuk memutus perangkat lain' : 'Putus semua sesi login akun ini seketika'}
                            onClick={() => setRevokeTarget(account)}
                          >
                            Putus Sesi
                          </Button>
                          <Button
                            variant="danger"
                            size="xs"
                            disabled={isSelf}
                            title={isSelf ? 'Tidak dapat menghapus akun yang sedang digunakan' : 'Hapus akun'}
                            onClick={() => setDeleteTarget(account)}
                          >
                            Hapus
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Multi-Role Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingUser ? `Edit Akun & Peran — @${editingUser.username}` : 'Tambah Akun Baru'}
        size="lg"
      >
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          {/* Basic Info */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 'var(--space-3)' }}>
            <div>
              <label style={labelStyle}>Nama Lengkap *</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Contoh: Ahmad Fauzi, S.Pd."
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Username *</label>
              <input
                type="text"
                required
                value={formData.username}
                onChange={(e) => setFormData({ ...formData, username: e.target.value.replace(/\s+/g, '') })}
                placeholder="guru_ahmad"
                style={inputStyle}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 'var(--space-3)' }}>
            <div>
              <label style={labelStyle}>Tipe Akun Utama *</label>
              <select
                value={formData.role}
                onChange={(e) => handleAccountTypeChange(e.target.value)}
                style={inputStyle}
              >
                {ACCOUNT_TYPE_OPTIONS.map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>
                {editingUser ? 'Password Baru (opsional)' : 'Password * (min. 6 karakter)'}
              </label>
              <input
                type="password"
                required={!editingUser}
                minLength={editingUser ? undefined : 6}
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder={editingUser ? 'Kosongkan jika tidak diubah' : 'Minimal 6 karakter'}
                style={inputStyle}
              />
            </div>
          </div>

          {/* Multi-Role Teacher Configuration */}
          {isMultiRoleAccount && (
            <>
              <div>
                <label style={labelStyle}>
                  Hubungkan ke Master Data Guru {(hasWaliRole || hasMapelRole) ? '*' : '(Opsional)'}
                </label>
                <select
                  value={formData.teacherId}
                  onChange={(e) => handleTeacherChange(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">— Pilih Data Guru —</option>
                  {teachers.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.nip ? `(${t.nip})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4 Core Functional Roles */}
              <div>
                <label style={labelStyle}>Peran Aktif (Bisa Lebih dari Satu)</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
                  {FUNCTIONAL_ROLE_LIST.map((roleMeta) => {
                    const checked = formData.roles.includes(roleMeta.key);
                    return (
                      <label
                        key={roleMeta.key}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                          padding: '12px 14px',
                          borderRadius: 'var(--radius-lg)',
                          border: `1.5px solid ${checked ? roleMeta.color : 'var(--color-border)'}`,
                          background: checked ? roleMeta.bg : 'var(--color-surface)',
                          cursor: 'pointer',
                          transition: 'border-color 150ms ease, background 150ms ease',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFunctionalRole(roleMeta.key)}
                          style={{ marginTop: '2px', width: '16px', height: '16px', accentColor: roleMeta.color, flexShrink: 0 }}
                        />
                        <span style={{ minWidth: 0 }}>
                          <strong style={{ display: 'block', fontSize: 'var(--font-size-sm)', color: 'var(--color-text)' }}>
                            {roleMeta.label}
                          </strong>
                          <span style={{ display: 'block', fontSize: '11px', color: 'var(--color-text-secondary)', lineHeight: 1.4, marginTop: '2px' }}>
                            {roleMeta.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Admin-Only Wali Kelas Picker */}
              {hasWaliRole && (
                <div style={{
                  padding: '14px 16px',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid #A7F3D0',
                  background: '#F0FDF4',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 'var(--font-size-sm)', color: '#065F46' }}>
                      Penetapan Kelas Binaan (Wali Kelas — Khusus Admin)
                    </strong>
                    <span style={{ fontSize: '11px', color: '#047857', fontWeight: 600 }}>
                      {formData.homeroomClassIds.length} kelas dipilih
                    </span>
                  </div>
                  <p style={{ fontSize: '11px', color: '#047857', marginBottom: '10px', lineHeight: 1.4 }}>
                    Memilih kelas di sini otomatis menetapkan guru ini sebagai Wali Kelas resmi pada data master kelas.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {classes.map(cls => {
                      const clsId = String(cls.id);
                      const isSelected = formData.homeroomClassIds.includes(clsId);
                      const ownedByOther = cls.teacherId && String(cls.teacherId) !== String(formData.teacherId);
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => toggleHomeroomClass(cls.id)}
                          title={ownedByOther ? `Saat ini diampu: ${cls.homeroomTeacher}` : cls.name}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            border: `1.5px solid ${isSelected ? '#059669' : '#CBD5E1'}`,
                            background: isSelected ? '#059669' : '#FFFFFF',
                            color: isSelected ? '#FFFFFF' : '#334155',
                            transition: 'all 120ms ease',
                          }}
                        >
                          {cls.name}
                          {ownedByOther && !isSelected ? ` · ${cls.homeroomTeacher?.split(',')[0] || 'Terisi'}` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Guru Mapel Teaching Assignment Matrix (Mapel + Kelas) */}
              {hasMapelRole && (
                <div style={{
                  padding: '14px 16px',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid #C7D2FE',
                  background: '#F8FAFF',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px', flexWrap: 'wrap' }}>
                    <div>
                      <strong style={{ fontSize: 'var(--font-size-sm)', color: '#3730A3', display: 'block' }}>
                        Penugasan Mengajar (Mata Pelajaran + Kelas)
                      </strong>
                      <span style={{ fontSize: '11px', color: '#4F46E5' }}>
                        Satu mapel (mis. Matematika) bisa diajar guru berbeda di kelas berbeda; 1 guru juga bisa mengampu 2+ mapel.
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <Button type="button" variant="outline" size="xs" onClick={handleImportFromSchedule}>
                        Tarik dari Jadwal
                      </Button>
                      <Button type="button" variant="secondary" size="xs" onClick={addSubjectRow}>
                        + Tambah Mapel
                      </Button>
                    </div>
                  </div>

                  {formData.subjectRows.length === 0 ? (
                    <div style={{
                      padding: '14px',
                      borderRadius: '10px',
                      border: '1px dashed #CBD5E1',
                      background: '#FFFFFF',
                      fontSize: '12px',
                      color: '#64748B',
                      textAlign: 'center',
                    }}>
                      Belum ada pasangan Mapel & Kelas. Klik <strong>+ Tambah Mapel</strong> atau <strong>Tarik dari Jadwal</strong> untuk membatasi kelas yang diajar guru ini.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
                      {formData.subjectRows.map((row, rowIdx) => (
                        <div
                          key={rowIdx}
                          style={{
                            padding: '12px',
                            borderRadius: '10px',
                            background: '#FFFFFF',
                            border: '1px solid #E2E8F0',
                          }}
                        >
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px' }}>
                            <select
                              value={row.subjectId}
                              onChange={(e) => updateSubjectRowSubject(rowIdx, e.target.value)}
                              style={{ ...inputStyle, padding: '6px 10px', flex: 1 }}
                            >
                              <option value="">— Pilih Mata Pelajaran —</option>
                              {subjects.map(s => (
                                <option key={s.id} value={s.id}>{s.nama || s.name}</option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => removeSubjectRow(rowIdx)}
                            >
                              Hapus
                            </Button>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {classes.map(cls => {
                              const selected = row.kelasIds.includes(String(cls.id));
                              return (
                                <button
                                  key={cls.id}
                                  type="button"
                                  onClick={() => toggleSubjectRowClass(rowIdx, cls.id)}
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: '7px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    border: `1px solid ${selected ? '#4F46E5' : '#CBD5E1'}`,
                                    background: selected ? '#4F46E5' : '#F8FAFC',
                                    color: selected ? '#FFFFFF' : '#475569',
                                  }}
                                >
                                  {cls.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {formData.role === USER_ROLES.WALI_MURID && (
            <div>
              <label style={labelStyle}>Hubungkan ke Data Siswa * (Wajib untuk akses monitoring anak)</label>
              <select
                required
                value={formData.studentId}
                onChange={(e) => setFormData({ ...formData, studentId: e.target.value })}
                style={inputStyle}
              >
                <option value="">— Pilih siswa yang dipantau —</option>
                {students.map(s => (
                  <option key={s.id} value={s.id}>{s.name} ({s.class})</option>
                ))}
              </select>
            </div>
          )}

          {editingUser && (
            <label style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '12px 14px',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid var(--color-border)',
              background: formData.isActive ? '#ECFDF5' : '#FEF2F2',
              cursor: currentUser?.id === editingUser.id ? 'not-allowed' : 'pointer',
              opacity: currentUser?.id === editingUser.id ? 0.7 : 1,
            }}>
              <input
                type="checkbox"
                disabled={currentUser?.id === editingUser.id}
                checked={formData.isActive !== false}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                style={{ marginTop: '3px', width: '16px', height: '16px' }}
              />
              <span>
                <strong style={{ display: 'block', fontSize: 'var(--font-size-sm)', color: 'var(--color-text)' }}>
                  Status Akun Aktif
                </strong>
                <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', lineHeight: 1.4, display: 'block', marginTop: '2px' }}>
                  Jika dinonaktifkan, seluruh sesi perangkat aktif akun ini langsung diputus otomatis.
                </span>
              </span>
            </label>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-1)' }}>
            <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>Batal</Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editingUser ? 'Simpan Perubahan' : 'Buat Akun'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Revoke Sessions Confirmation Modal */}
      <Modal
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Konfirmasi Putus Semua Sesi"
        size="sm"
      >
        <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', marginBottom: 'var(--space-5)', lineHeight: 1.6 }}>
          Putus paksa semua sesi login aktif milik <strong>{revokeTarget?.name}</strong> (@{revokeTarget?.username}) di semua HP dan komputer? Pengguna akan diminta login ulang seketika.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
          <Button variant="ghost" onClick={() => setRevokeTarget(null)}>Batal</Button>
          <Button
            variant="danger"
            loading={revokeMutation.isPending}
            onClick={() => revokeTarget && revokeMutation.mutate(revokeTarget.id)}
          >
            Ya, Putus Semua Sesi
          </Button>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Konfirmasi Hapus Akun"
        size="sm"
      >
        <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', marginBottom: 'var(--space-5)', lineHeight: 1.6 }}>
          Apakah Anda yakin ingin menghapus akun <strong>{deleteTarget?.name}</strong> (@{deleteTarget?.username})? Pengguna ini tidak akan bisa login lagi.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
          >
            Ya, Hapus Akun
          </Button>
        </div>
      </Modal>
    </div>
  );
}
