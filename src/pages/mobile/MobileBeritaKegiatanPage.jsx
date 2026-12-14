/* ============================================================
   MobileBeritaKegiatanPage.jsx — Hub Berita & Info Internal SIA
   Dirancang mobile-first (ramah HP) sekaligus lapang di desktop:
   1. Papan Info Internal (khusus warga SIA, 0% bocor ke publik)
   2. Tulis Berita / Kegiatan (template cepat 1-klik, auto-kompres
      maks 3 foto, draf, revisi, role-aware Publik vs Internal)
   3. Kiriman Saya (pantau status review, catatan revisi, share WA)
   ============================================================ */

import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import {
  addNews,
  deleteNews,
  getInternalNews,
  getJakartaToday,
  getMyNewsSubmissions,
  updateNews,
} from '../../services/api';
import {
  EDITORIAL_AUDIENCE_OPTIONS,
  EDITORIAL_INTERNAL_CATEGORIES,
  EDITORIAL_MAJOR_TAGS,
  EDITORIAL_PUBLIC_CATEGORIES,
  EDITORIAL_STARTER_TEMPLATES,
  EDITORIAL_STATUS_META,
  EDITORIAL_TEACHER_CATEGORIES,
  EDITORIAL_VISIBILITY_META,
  SCHOOL_INFO,
} from '../../config/constants';
import { compressEditorialPhoto, MAX_EDITORIAL_PHOTOS } from '../../utils/imageCompress';
import Toast from '../../components/ui/Toast';

const inputStyle = {
  width: '100%',
  minHeight: '44px',
  padding: '10px 13px',
  borderRadius: '10px',
  border: '1.5px solid #CBD5E1',
  background: '#FFFFFF',
  color: '#0F172A',
  fontSize: '14px',
};

const labelStyle = {
  display: 'block',
  fontSize: '12.5px',
  fontWeight: 700,
  color: '#334155',
  marginBottom: '6px',
};

function formatDateID(dateStr) {
  if (!dateStr) return '-';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function buildWhatsappShareUrl(article) {
  const origin = typeof window !== 'undefined' ? window.location.origin : SCHOOL_INFO.website;
  const url = `${origin}/berita/${encodeURIComponent(article.id)}`;
  const text = [
    `*${article.title}*`,
    '',
    article.excerpt || '',
    '',
    `Baca selengkapnya di website resmi ${SCHOOL_INFO.name}:`,
    url,
  ]
    .filter(Boolean)
    .join('\n');
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function getAudienceShortLabel(value) {
  if (value === 'guru_staff') return 'Khusus Guru & Staff';
  if (value === 'guru_siswa') return 'Guru & Siswa/Wali';
  return 'Semua Warga Sekolah';
}

function createInitialForm(canPublishInternal, preferredMode = 'publik') {
  const visibility = canPublishInternal && preferredMode === 'internal' ? 'internal' : 'publik';
  const defaultCategory =
    visibility === 'internal'
      ? EDITORIAL_INTERNAL_CATEGORIES[0]
      : canPublishInternal
        ? EDITORIAL_PUBLIC_CATEGORIES[0]
        : EDITORIAL_TEACHER_CATEGORIES[0];

  return {
    title: '',
    visibility,
    audience: 'guru_staff',
    category: defaultCategory,
    majorTag: 'Umum',
    date: getJakartaToday(),
    expiresAt: '',
    pinned: false,
    content: '',
    gallery: [],
  };
}

export default function MobileBeritaKegiatanPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasCapability } = useAuth();

  const canSubmit = hasCapability('canSubmitPublicNews');
  const canPublishInternal = hasCapability('canPublishInternalNews');

  const requestedTab = searchParams.get('tab');
  const requestedMode = searchParams.get('mode');
  const initialTab =
    requestedTab === 'tulis' && canSubmit
      ? 'tulis'
      : requestedTab === 'kiriman' && canSubmit
        ? 'kiriman'
        : 'internal';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [toast, setToast] = useState(null);

  // Tab 1 (Internal Board) state
  const [internalCategory, setInternalCategory] = useState('Semua');
  const [internalSearch, setInternalSearch] = useState('');
  const [selectedInternal, setSelectedInternal] = useState(null);

  // Tab 2 (Composer) state
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(() => createInitialForm(canPublishInternal, requestedMode || 'publik'));
  const [compressing, setCompressing] = useState(false);

  // Tab 3 (My Submissions) state
  const [mineStatusFilter, setMineStatusFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Sync URL query params when navigated via shortcuts
  useEffect(() => {
    if (requestedTab === 'tulis' && canSubmit) {
      setActiveTab('tulis');
      if (requestedMode === 'internal' && canPublishInternal && !editingItem) {
        setForm((prev) => ({
          ...prev,
          visibility: 'internal',
          category: EDITORIAL_INTERNAL_CATEGORIES[0],
        }));
      }
    } else if (requestedTab === 'kiriman' && canSubmit) {
      setActiveTab('kiriman');
    } else if (requestedTab === 'internal') {
      setActiveTab('internal');
    }
  }, [requestedTab, requestedMode, canSubmit, canPublishInternal, editingItem]);

  const { data: internalList = [], isLoading: loadingInternal } = useQuery({
    queryKey: ['internal-news'],
    queryFn: () => getInternalNews(),
    staleTime: 60 * 1000,
  });

  const { data: mySubmissions = [], isLoading: loadingMine } = useQuery({
    queryKey: ['my-news-submissions'],
    queryFn: getMyNewsSubmissions,
    enabled: canSubmit,
    staleTime: 60 * 1000,
  });

  const invalidateEditorialCaches = () => {
    queryClient.invalidateQueries({ queryKey: ['internal-news'] });
    queryClient.invalidateQueries({ queryKey: ['my-news-submissions'] });
    queryClient.invalidateQueries({ queryKey: ['portal-editorial-queue'] });
    queryClient.invalidateQueries({ queryKey: ['news'] });
    queryClient.invalidateQueries({ queryKey: ['mobile-news'] });
  };

  const submitMutation = useMutation({
    mutationFn: async ({ payload, editingId }) => {
      if (editingId) return updateNews(editingId, payload);
      return addNews(payload);
    },
    onSuccess: (res, vars) => {
      if (res?.success) {
        invalidateEditorialCaches();
        const savedStatus = res.data?.status || vars.payload.status;
        const savedVis = res.data?.visibility || vars.payload.visibility;
        let msg = res.message || 'Tulisan berhasil disimpan.';
        if (savedStatus === 'draft') {
          msg = 'Draf tersimpan. Anda dapat melanjutkan dan mengirimnya kapan saja dari tab Kiriman Saya.';
        } else if (savedVis === 'internal' && savedStatus === 'tayang') {
          msg = 'Info Internal langsung tayang di Papan Info SIA.';
        } else if (savedStatus === 'menunggu_review') {
          msg = 'Berita terkirim ke Antrean Review Admin Profil untuk ditinjau sebelum tayang.';
        }
        setToast({ message: msg, type: 'success' });
        setEditingItem(null);
        setForm(createInitialForm(canPublishInternal, 'publik'));
        const nextTab = savedVis === 'internal' && savedStatus === 'tayang' ? 'internal' : 'kiriman';
        setActiveTab(nextTab);
        setSearchParams({ tab: nextTab }, { replace: true });
      } else {
        setToast({ message: res?.error || 'Gagal menyimpan berita.', type: 'error' });
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteNews(id),
    onSuccess: (res) => {
      if (res?.success) {
        invalidateEditorialCaches();
        setDeleteTarget(null);
        setToast({ message: 'Tulisan berhasil dihapus.', type: 'success' });
      } else {
        setToast({ message: res?.error || 'Gagal menghapus tulisan.', type: 'error' });
      }
    },
  });

  const revisionCount = useMemo(
    () => mySubmissions.filter((item) => item.status === 'revisi').length,
    [mySubmissions]
  );

  const filteredInternal = useMemo(() => {
    const q = internalSearch.trim().toLowerCase();
    return internalList.filter((item) => {
      const catOk = internalCategory === 'Semua' || item.category === internalCategory;
      const searchOk =
        !q ||
        (item.title || '').toLowerCase().includes(q) ||
        (item.content || '').toLowerCase().includes(q) ||
        (item.author || '').toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [internalList, internalCategory, internalSearch]);

  const filteredMine = useMemo(() => {
    if (mineStatusFilter === 'all') return mySubmissions;
    return mySubmissions.filter((item) => item.status === mineStatusFilter);
  }, [mySubmissions, mineStatusFilter]);

  const availableCategories = useMemo(() => {
    if (form.visibility === 'internal') return EDITORIAL_INTERNAL_CATEGORIES;
    return canPublishInternal ? EDITORIAL_PUBLIC_CATEGORIES : EDITORIAL_TEACHER_CATEGORIES;
  }, [form.visibility, canPublishInternal]);

  const visibleTemplates = useMemo(
    () => EDITORIAL_STARTER_TEMPLATES.filter((t) => canPublishInternal || t.visibility === 'publik'),
    [canPublishInternal]
  );

  const switchTab = (tabKey) => {
    setActiveTab(tabKey);
    setSearchParams({ tab: tabKey }, { replace: true });
  };

  const applyTemplate = (tpl) => {
    const nextVis = canPublishInternal ? tpl.visibility : 'publik';
    setForm((prev) => ({
      ...prev,
      visibility: nextVis,
      category: tpl.category,
      title: prev.title.trim() ? prev.title : tpl.titlePlaceholder,
      content: tpl.content,
    }));
    setToast({ message: `Kerangka "${tpl.label}" diterapkan. Tinggal sesuaikan teks dalam tanda kurung.`, type: 'success' });
  };

  const startEditSubmission = (item) => {
    const safeVis = canPublishInternal ? item.visibility || 'publik' : 'publik';
    const validCats =
      safeVis === 'internal'
        ? EDITORIAL_INTERNAL_CATEGORIES
        : canPublishInternal
          ? EDITORIAL_PUBLIC_CATEGORIES
          : EDITORIAL_TEACHER_CATEGORIES;

    setEditingItem(item);
    setForm({
      title: item.title || '',
      visibility: safeVis,
      audience: item.audience || 'guru_staff',
      category: validCats.includes(item.category) ? item.category : validCats[0],
      majorTag: item.majorTag || 'Umum',
      date: item.date || getJakartaToday(),
      expiresAt: item.expiresAt || '',
      pinned: Boolean(item.pinned),
      content: item.content || '',
      gallery: Array.isArray(item.gallery)
        ? item.gallery
        : item.image
          ? [{ url: item.image, caption: '' }]
          : [],
    });
    switchTab('tulis');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = MAX_EDITORIAL_PHOTOS - form.gallery.length;
    if (remaining <= 0) {
      setToast({ message: `Maksimal ${MAX_EDITORIAL_PHOTOS} foto dokumentasi per berita.`, type: 'error' });
      return;
    }

    setCompressing(true);
    try {
      const added = [];
      for (const file of files.slice(0, remaining)) {
        const compressed = await compressEditorialPhoto(file);
        added.push({
          url: compressed.dataUrl,
          caption: '',
          metaInfo: `${compressed.originalSizeKb} KB → ${compressed.compressedSizeKb} KB`,
          isPortrait: !compressed.isLandscape,
        });
      }
      setForm((prev) => ({ ...prev, gallery: [...prev.gallery, ...added] }));
    } catch (err) {
      setToast({ message: err.message || 'Gagal memproses foto. Gunakan format JPG, PNG, atau WebP.', type: 'error' });
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = (targetStatus) => {
    const cleanTitle = form.title.trim();
    const cleanContent = form.content.trim();

    if (cleanTitle.length < 5) {
      setToast({ message: 'Judul berita minimal 5 karakter.', type: 'error' });
      return;
    }
    if (cleanContent.length < 20) {
      setToast({ message: 'Isi berita minimal 20 karakter agar informatif dibaca.', type: 'error' });
      return;
    }

    const effectiveVisibility = canPublishInternal ? form.visibility : 'publik';
    const effectiveStatus =
      targetStatus === 'draft'
        ? 'draft'
        : effectiveVisibility === 'internal' && canPublishInternal
          ? 'tayang'
          : 'menunggu_review';

    submitMutation.mutate({
      editingId: editingItem?.id || null,
      payload: {
        title: cleanTitle,
        visibility: effectiveVisibility,
        audience: effectiveVisibility === 'publik' ? 'semua' : form.audience,
        category: form.category,
        majorTag: form.majorTag,
        date: form.date || getJakartaToday(),
        expiresAt: effectiveVisibility === 'publik' ? null : form.expiresAt || null,
        pinned: canPublishInternal ? Boolean(form.pinned) : false,
        status: effectiveStatus,
        content: cleanContent,
        gallery: form.gallery.map((g) => ({ url: g.url, caption: g.caption || '' })),
        image: form.gallery[0]?.url || null,
      },
    });
  };

  const primaryPublishLabel =
    form.visibility === 'internal' && canPublishInternal
      ? editingItem
        ? 'Simpan & Perbarui Info Internal'
        : 'Terbitkan ke Papan Internal'
      : editingItem?.status === 'revisi'
        ? 'Kirim Ulang Hasil Revisi'
        : 'Kirim untuk Ditinjau Admin';

  return (
    <div style={{ padding: '16px 16px 32px' }}>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Compact Top Page Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <button
            type="button"
            onClick={() => navigate('/app/home')}
            aria-label="Kembali ke beranda"
            className="sia-client-icon-btn"
            style={{ marginLeft: '-8px' }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.02em' }}>
              Berita & Info Sekolah
            </h1>
            <p style={{ margin: '1px 0 0', fontSize: '12px', color: '#64748B' }}>
              {canPublishInternal
                ? 'Papan info internal SIA & publikasi kegiatan sekolah'
                : 'Papan info internal & kirim berita kegiatan kelas ke website sekolah'}
            </p>
          </div>
        </div>
      </div>

      {/* 3-Tab Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Menu berita dan info internal"
        style={{
          display: 'grid',
          gridTemplateColumns: canSubmit ? 'repeat(3, minmax(0, 1fr))' : '1fr',
          gap: '6px',
          padding: '5px',
          borderRadius: '12px',
          background: '#E2E8F0',
          marginBottom: '18px',
        }}
      >
        {[
          { key: 'internal', label: 'Info Internal', count: internalList.length },
          ...(canSubmit
            ? [
                { key: 'tulis', label: editingItem ? 'Edit Tulisan' : 'Tulis Berita', count: 0 },
                { key: 'kiriman', label: 'Kiriman Saya', count: revisionCount, isAlert: revisionCount > 0 },
              ]
            : []),
        ].map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchTab(tab.key)}
              style={{
                minHeight: '40px',
                padding: '6px 8px',
                borderRadius: '9px',
                border: 'none',
                background: active ? '#FFFFFF' : 'transparent',
                color: active ? '#0F254A' : '#475569',
                fontSize: '12.5px',
                fontWeight: active ? 700 : 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                boxShadow: active ? '0 1px 3px rgba(15, 23, 42, 0.08)' : 'none',
                transition: 'background-color 150ms ease',
              }}
            >
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {tab.label}
              </span>
              {tab.count > 0 && (
                <span
                  style={{
                    minWidth: '18px',
                    height: '18px',
                    padding: '0 5px',
                    borderRadius: '6px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: tab.isAlert ? '#DC2626' : active ? '#0F766E' : '#CBD5E1',
                    color: tab.isAlert || active ? '#FFFFFF' : '#334155',
                  }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ============================================================
          TAB 1: PAPAN INFO INTERNAL (KHUSUS SIA)
          ============================================================ */}
      {activeTab === 'internal' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Context Banner + Quick Internal Post CTA for Wakasek/Kepsek/Staff/Admin */}
          <div
            className="sia-client-surface"
            style={{
              padding: '14px 16px',
              borderLeft: '3px solid #0F766E',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ flex: '1 1 220px' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F254A' }}>
                Papan Pengumuman Internal Sekolah
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                Hanya dapat dibaca di dalam aplikasi SIA — tidak pernah tampil di website publik.
              </div>
            </div>
            {canPublishInternal && (
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setForm(createInitialForm(true, 'internal'));
                  switchTab('tulis');
                }}
                style={{
                  minHeight: '38px',
                  padding: '0 14px',
                  borderRadius: '9px',
                  border: 'none',
                  background: '#0F766E',
                  color: '#FFFFFF',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                + Buat Info Internal
              </button>
            )}
          </div>

          {/* Search & Category Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <input
              type="text"
              value={internalSearch}
              onChange={(e) => setInternalSearch(e.target.value)}
              placeholder="Cari info rapat, edaran kurikulum, atau pengirim..."
              style={inputStyle}
            />

            <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
              {['Semua', ...EDITORIAL_INTERNAL_CATEGORIES].map((cat) => {
                const active = internalCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setInternalCategory(cat)}
                    style={{
                      minHeight: '34px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      border: active ? '1.5px solid #0F766E' : '1px solid #CBD5E1',
                      background: active ? '#F0FDFA' : '#FFFFFF',
                      color: active ? '#0F766E' : '#475569',
                      fontSize: '12px',
                      fontWeight: active ? 700 : 600,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Internal Feed List */}
          {loadingInternal ? (
            <div className="sia-client-surface" style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13.5px' }}>
              Memuat papan info internal...
            </div>
          ) : filteredInternal.length === 0 ? (
            <div className="sia-client-surface" style={{ padding: '28px 18px', textAlign: 'center', color: '#64748B', fontSize: '13.5px' }}>
              Belum ada pengumuman internal yang sesuai dengan filter ini.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredInternal.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedInternal(item)}
                  className="sia-client-surface"
                  style={{
                    width: '100%',
                    padding: '15px 16px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderLeft: item.pinned ? '3px solid #1D4ED8' : '3px solid #0F766E',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', fontSize: '11.5px' }}>
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: '6px',
                        background: '#F0FDFA',
                        border: '1px solid #99F6E4',
                        color: '#0F766E',
                        fontWeight: 700,
                      }}
                    >
                      {item.category}
                    </span>
                    {item.pinned && (
                      <span style={{ color: '#1D4ED8', fontWeight: 700 }}>• Disematkan</span>
                    )}
                    <span style={{ color: '#64748B', marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}>
                      {formatDateID(item.date)}
                    </span>
                  </div>

                  <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', lineHeight: 1.35 }}>
                    {item.title}
                  </div>

                  <div
                    style={{
                      fontSize: '13px',
                      color: '#475569',
                      lineHeight: 1.5,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.excerpt}
                  </div>

                  <div style={{ fontSize: '11.5px', color: '#64748B', display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '2px' }}>
                    <span>Oleh <strong style={{ color: '#334155' }}>{item.author}</strong> ({item.authorRoleLabel})</span>
                    <span>· {getAudienceShortLabel(item.audience)}</span>
                    {item.expiresAt && <span>· s.d. {formatDateID(item.expiresAt)}</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 2: TULIS BERITA / KEGIATAN (RAMAH HP)
          ============================================================ */}
      {activeTab === 'tulis' && canSubmit && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Active Edit / Revision Notice Banner */}
          {editingItem && (
            <div
              style={{
                padding: '13px 15px',
                borderRadius: '12px',
                background: editingItem.status === 'revisi' ? '#FEF2F2' : '#EFF6FF',
                border: editingItem.status === 'revisi' ? '1px solid #FECACA' : '1px solid #BFDBFE',
                color: editingItem.status === 'revisi' ? '#991B1B' : '#1E3A8A',
                fontSize: '13px',
                lineHeight: 1.5,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <strong>
                  {editingItem.status === 'revisi' ? 'Memperbaiki Artikel Sesuai Catatan Revisi' : 'Mengedit Tulisan Anda'}
                </strong>
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setForm(createInitialForm(canPublishInternal, 'publik'));
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'inherit',
                    fontSize: '12px',
                    fontWeight: 700,
                    textDecoration: 'underline',
                    cursor: 'pointer',
                  }}
                >
                  Batal Edit
                </button>
              </div>
              {editingItem.reviewNote && (
                <div>
                  Catatan Admin Profil: <strong>"{editingItem.reviewNote}"</strong>
                </div>
              )}
            </div>
          )}

          {/* 1-Click Starter Templates (Only when creating new) */}
          {!editingItem && (
            <section className="sia-client-surface" style={{ padding: '14px 16px' }}>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F254A', marginBottom: '8px' }}>
                Template Cepat 1-Klik (Opsional)
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {visibleTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    style={{
                      minHeight: '36px',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: '1px solid #CBD5E1',
                      background: '#F8FAFC',
                      color: '#0F254A',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Main Composer Surface */}
          <div className="sia-client-surface" style={{ padding: '18px 16px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
            {/* Destination / Visibility Selector (Role-Aware) */}
            <div>
              <label style={labelStyle}>Tujuan Tayang</label>
              {canPublishInternal ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))', gap: '8px' }}>
                  {['publik', 'internal', 'keduanya'].map((visKey) => {
                    const meta = EDITORIAL_VISIBILITY_META[visKey];
                    const active = form.visibility === visKey;
                    return (
                      <button
                        key={visKey}
                        type="button"
                        onClick={() => {
                          const nextCats =
                            visKey === 'internal'
                              ? EDITORIAL_INTERNAL_CATEGORIES
                              : EDITORIAL_PUBLIC_CATEGORIES;
                          setForm((prev) => ({
                            ...prev,
                            visibility: visKey,
                            category: nextCats.includes(prev.category) ? prev.category : nextCats[0],
                          }));
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: active ? `1.5px solid ${meta.color}` : '1px solid #CBD5E1',
                          background: active ? meta.bg : '#FFFFFF',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: '13px', fontWeight: 700, color: active ? meta.color : '#0F172A' }}>
                          {meta.shortLabel}
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px', lineHeight: 1.35 }}>
                          {visKey === 'internal'
                            ? 'Langsung tayang di SIA'
                            : visKey === 'publik'
                              ? 'Ke Web Profil (review)'
                              : 'Web Profil + Info SIA'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div
                  style={{
                    padding: '11px 13px',
                    borderRadius: '10px',
                    background: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    color: '#1E40AF',
                    fontSize: '12.5px',
                    lineHeight: 1.5,
                  }}
                >
                  <strong>Publik (Website Profil Sekolah)</strong> — Kiriman Anda akan ditinjau singkat oleh Admin Profil sebelum tayang ke masyarakat. <em>(Tag Internal khusus untuk Wakasek, Kesiswaan, atau Kurikulum.)</em>
                </div>
              )}
            </div>

            {/* Category & Major Tag */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: '12px' }}>
              <div>
                <label htmlFor="mob-news-category" style={labelStyle}>
                  Kategori *
                </label>
                <select
                  id="mob-news-category"
                  value={form.category}
                  onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                  style={inputStyle}
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="mob-news-major" style={labelStyle}>
                  Tag Jurusan
                </label>
                <select
                  id="mob-news-major"
                  value={form.majorTag}
                  onChange={(e) => setForm((prev) => ({ ...prev, majorTag: e.target.value }))}
                  style={inputStyle}
                >
                  {EDITORIAL_MAJOR_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag === 'Umum' ? 'Umum (Semua Jurusan)' : tag}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="mob-news-date" style={labelStyle}>
                  Tanggal Kegiatan *
                </label>
                <input
                  id="mob-news-date"
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Internal-only options (Audience, Expiry, Pin) */}
            {canPublishInternal && form.visibility !== 'publik' && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: '#F0FDFA',
                  border: '1px solid #99F6E4',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '10px' }}>
                  <div>
                    <label htmlFor="mob-news-audience" style={labelStyle}>
                      Target Pembaca Internal
                    </label>
                    <select
                      id="mob-news-audience"
                      value={form.audience}
                      onChange={(e) => setForm((prev) => ({ ...prev, audience: e.target.value }))}
                      style={inputStyle}
                    >
                      {EDITORIAL_AUDIENCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="mob-news-expiry" style={labelStyle}>
                      Berlaku Sampai (Opsional)
                    </label>
                    <input
                      id="mob-news-expiry"
                      type="date"
                      value={form.expiresAt}
                      onChange={(e) => setForm((prev) => ({ ...prev, expiresAt: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#0F254A', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.pinned}
                    onChange={(e) => setForm((prev) => ({ ...prev, pinned: e.target.checked }))}
                  />
                  <span>Sematkan (Pin) di posisi paling atas Papan Info Internal</span>
                </label>
              </div>
            )}

            {/* Title */}
            <div>
              <label htmlFor="mob-news-title" style={labelStyle}>
                Judul Kegiatan / Berita *
              </label>
              <input
                id="mob-news-title"
                type="text"
                maxLength={180}
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Contoh: Siswa XI TITL Praktik Instalasi Panel Tenaga Listrik di Bengkel"
                style={inputStyle}
              />
            </div>

            {/* Content */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label htmlFor="mob-news-content" style={{ ...labelStyle, marginBottom: 0 }}>
                  Isi Berita / Cerita Kegiatan *
                </label>
                <span style={{ fontSize: '11.5px', color: form.content.trim().length < 20 ? '#B45309' : '#64748B', fontVariantNumeric: 'tabular-nums' }}>
                  {form.content.trim().length} karakter
                </span>
              </div>
              <textarea
                id="mob-news-content"
                rows={6}
                value={form.content}
                onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))}
                placeholder="Ceritakan apa yang dipelajari atau dilakukan siswa hari ini (minimal 2–3 kalimat agar menarik dibaca orang tua & masyarakat)..."
                style={{ ...inputStyle, minHeight: '140px', resize: 'vertical', lineHeight: 1.6 }}
              />
            </div>

            {/* Photo Upload (Max 3 with Client Auto-Compress) */}
            <div style={{ padding: '14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#0F254A' }}>
                  Foto Dokumentasi ({form.gallery.length}/{MAX_EDITORIAL_PHOTOS})
                </span>
                {form.gallery.length < MAX_EDITORIAL_PHOTOS && (
                  <label
                    style={{
                      minHeight: '36px',
                      padding: '0 14px',
                      borderRadius: '9px',
                      background: '#1D4ED8',
                      color: '#FFFFFF',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      cursor: compressing ? 'wait' : 'pointer',
                    }}
                  >
                    {compressing ? 'Mengompres foto...' : '+ Tambah Foto'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={compressing}
                      onChange={handlePhotoUpload}
                      style={{ display: 'none' }}
                    />
                  </label>
                )}
              </div>

              <div style={{ fontSize: '11.5px', color: '#64748B', lineHeight: 1.45, marginBottom: form.gallery.length ? '10px' : 0 }}>
                Foto otomatis dikompres ringan langsung dari HP agar hemat kuota. Disarankan foto mendatar (landscape); foto pertama menjadi sampul berita.
              </div>

              {form.gallery.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))', gap: '10px' }}>
                  {form.gallery.map((photo, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: '#FFFFFF',
                        border: '1px solid #CBD5E1',
                        borderRadius: '10px',
                        padding: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      <img
                        src={photo.url}
                        alt={`Dokumentasi ${idx + 1}`}
                        style={{ width: '100%', height: '104px', objectFit: 'cover', borderRadius: '7px' }}
                      />
                      <div style={{ fontSize: '11px', display: 'flex', justifyContent: 'space-between', gap: '4px', color: '#475569' }}>
                        <strong>{idx === 0 ? 'Sampul Utama' : `Foto ${idx + 1}`}</strong>
                        {photo.metaInfo && <span style={{ color: '#047857' }}>{photo.metaInfo}</span>}
                      </div>
                      {photo.isPortrait && (
                        <div style={{ fontSize: '10.5px', color: '#B45309' }}>
                          Foto berdiri (potret) — sampul terbaik adalah foto mendatar.
                        </div>
                      )}
                      <input
                        type="text"
                        value={photo.caption || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            gallery: prev.gallery.map((g, i) => (i === idx ? { ...g, caption: val } : g)),
                          }));
                        }}
                        placeholder="Keterangan singkat (opsional)"
                        style={{ ...inputStyle, minHeight: '34px', padding: '6px 9px', fontSize: '12px' }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            gallery: prev.gallery.filter((_, i) => i !== idx),
                          }))
                        }
                        style={{
                          minHeight: '32px',
                          borderRadius: '7px',
                          border: '1px solid #FECACA',
                          background: '#FEF2F2',
                          color: '#DC2626',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Hapus Foto
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Submit / Draft Action Buttons */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', paddingTop: '6px' }}>
              <button
                type="button"
                disabled={submitMutation.isPending || compressing}
                onClick={() => handleSave('draft')}
                style={{
                  flex: '1 1 130px',
                  minHeight: '46px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1.5px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#334155',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Simpan Draf
              </button>

              <button
                type="button"
                disabled={submitMutation.isPending || compressing}
                onClick={() => handleSave('submit')}
                style={{
                  flex: '2 1 200px',
                  minHeight: '46px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: form.visibility === 'internal' && canPublishInternal ? '#0F766E' : '#1D4ED8',
                  color: '#FFFFFF',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {submitMutation.isPending ? 'Mengirim...' : primaryPublishLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 3: KIRIMAN SAYA (PANTAU STATUS & REVISI)
          ============================================================ */}
      {activeTab === 'kiriman' && canSubmit && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Status Filter Row */}
          <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
            {[
              { key: 'all', label: `Semua (${mySubmissions.length})` },
              { key: 'revisi', label: `Perlu Revisi (${mySubmissions.filter((i) => i.status === 'revisi').length})` },
              { key: 'menunggu_review', label: `Menunggu Review (${mySubmissions.filter((i) => i.status === 'menunggu_review').length})` },
              { key: 'draft', label: `Draf (${mySubmissions.filter((i) => i.status === 'draft').length})` },
              { key: 'tayang', label: `Tayang (${mySubmissions.filter((i) => i.status === 'tayang').length})` },
            ].map((flt) => {
              const active = mineStatusFilter === flt.key;
              return (
                <button
                  key={flt.key}
                  type="button"
                  onClick={() => setMineStatusFilter(flt.key)}
                  style={{
                    minHeight: '34px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: active ? '1.5px solid #1D4ED8' : '1px solid #CBD5E1',
                    background: active ? '#EFF6FF' : '#FFFFFF',
                    color: active ? '#1D4ED8' : '#475569',
                    fontSize: '12px',
                    fontWeight: active ? 700 : 600,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  {flt.label}
                </button>
              );
            })}
          </div>

          {loadingMine ? (
            <div className="sia-client-surface" style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13.5px' }}>
              Memuat daftar kiriman Anda...
            </div>
          ) : filteredMine.length === 0 ? (
            <div className="sia-client-surface" style={{ padding: '28px 18px', textAlign: 'center' }}>
              <p style={{ margin: '0 0 12px', color: '#64748B', fontSize: '13.5px' }}>
                {mySubmissions.length === 0
                  ? 'Anda belum pernah mengirim berita kegiatan. Yuk bagikan aktivitas belajar siswa hari ini.'
                  : 'Tidak ada tulisan dengan status ini.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setForm(createInitialForm(canPublishInternal, 'publik'));
                  switchTab('tulis');
                }}
                style={{
                  minHeight: '40px',
                  padding: '0 16px',
                  borderRadius: '9px',
                  border: 'none',
                  background: '#1D4ED8',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + Tulis Berita Pertama
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {filteredMine.map((item) => {
                const stMeta = EDITORIAL_STATUS_META[item.status] || EDITORIAL_STATUS_META.menunggu_review;
                const visMeta = EDITORIAL_VISIBILITY_META[item.visibility] || EDITORIAL_VISIBILITY_META.publik;
                const canEditOwn =
                  item.status === 'draft' ||
                  item.status === 'menunggu_review' ||
                  item.status === 'revisi' ||
                  (item.status === 'tayang' && item.visibility === 'internal');
                const canDeleteOwn = item.status === 'draft' || item.status === 'revisi' || item.status === 'menunggu_review';
                const canSharePublic =
                  item.status === 'tayang' && (item.visibility === 'publik' || item.visibility === 'keduanya');

                return (
                  <article
                    key={item.id}
                    className="sia-client-surface"
                    style={{
                      padding: '15px 16px',
                      borderColor: item.status === 'revisi' ? '#FCA5A5' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                      {item.image && (
                        <img
                          src={item.image}
                          alt={item.title}
                          style={{
                            width: '74px',
                            height: '58px',
                            objectFit: 'cover',
                            borderRadius: '8px',
                            border: '1px solid #E2E8F0',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '5px' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 700,
                              color: stMeta.color,
                              background: stMeta.bg,
                              border: `1px solid ${stMeta.border}`,
                            }}
                          >
                            {stMeta.label}
                          </span>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 700,
                              color: visMeta.color,
                              background: visMeta.bg,
                              border: `1px solid ${visMeta.border}`,
                            }}
                          >
                            {visMeta.shortLabel}
                          </span>
                        </div>
                        <h3 style={{ margin: '0 0 3px', fontSize: '14.5px', fontWeight: 700, color: '#0F172A', lineHeight: 1.35 }}>
                          {item.title}
                        </h3>
                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                          {item.category}
                          {item.majorTag && item.majorTag !== 'Umum' ? ` · ${item.majorTag}` : ''} · {formatDateID(item.date)}
                        </div>
                      </div>
                    </div>

                    {item.reviewNote && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          background: '#FEF2F2',
                          border: '1px solid #FECACA',
                          color: '#991B1B',
                          fontSize: '12.5px',
                          lineHeight: 1.45,
                        }}
                      >
                        <strong>Catatan Revisi Admin:</strong> {item.reviewNote}
                      </div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '8px', borderTop: '1px solid #F1F5F9' }}>
                      {canEditOwn && (
                        <button
                          type="button"
                          onClick={() => startEditSubmission(item)}
                          style={{
                            minHeight: '36px',
                            padding: '0 13px',
                            borderRadius: '8px',
                            border: 'none',
                            background: item.status === 'revisi' ? '#DC2626' : '#1D4ED8',
                            color: '#FFFFFF',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {item.status === 'revisi' ? 'Perbaiki Sekarang' : 'Edit Tulisan'}
                        </button>
                      )}

                      {canSharePublic && (
                        <a
                          href={buildWhatsappShareUrl(item)}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            minHeight: '36px',
                            padding: '0 13px',
                            borderRadius: '8px',
                            border: '1px solid #99F6E4',
                            background: '#F0FDFA',
                            color: '#0F766E',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            textDecoration: 'none',
                          }}
                        >
                          Bagikan ke WhatsApp
                        </a>
                      )}

                      {canDeleteOwn && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          style={{
                            minHeight: '36px',
                            padding: '0 12px',
                            borderRadius: '8px',
                            border: '1px solid #FECACA',
                            background: '#FFFFFF',
                            color: '#DC2626',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            marginLeft: 'auto',
                          }}
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL DETAIL INFO INTERNAL */}
      {selectedInternal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedInternal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '560px',
              maxHeight: '85vh',
              overflowY: 'auto',
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E2E6EC',
              padding: '22px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '10px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#0F766E',
                    background: '#F0FDFA',
                    border: '1px solid #99F6E4',
                    padding: '2px 8px',
                    borderRadius: '6px',
                  }}
                >
                  Internal SIA
                </span>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>
                  {selectedInternal.category}
                </span>
                <span style={{ fontSize: '12px', color: '#64748B' }}>
                  · {formatDateID(selectedInternal.date)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInternal(null)}
                aria-label="Tutup"
                className="sia-client-icon-btn"
                style={{ margin: '-10px -10px 0 0' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700, color: '#0F172A', lineHeight: 1.35 }}>
              {selectedInternal.title}
            </h3>

            <div style={{ fontSize: '12.5px', color: '#64748B', marginBottom: '14px' }}>
              Oleh <strong style={{ color: '#334155' }}>{selectedInternal.author}</strong> ({selectedInternal.authorRoleLabel}) · Target: {getAudienceShortLabel(selectedInternal.audience)}
              {selectedInternal.expiresAt ? ` · Berlaku s.d. ${formatDateID(selectedInternal.expiresAt)}` : ''}
            </div>

            {Array.isArray(selectedInternal.gallery) && selectedInternal.gallery.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '10px', marginBottom: '14px' }}>
                {selectedInternal.gallery.map((photo, idx) => (
                  <figure key={idx} style={{ margin: 0 }}>
                    <img
                      src={photo.url}
                      alt={photo.caption || selectedInternal.title}
                      style={{ width: '100%', height: '165px', objectFit: 'cover', borderRadius: '10px', border: '1px solid #E2E8F0' }}
                    />
                    {photo.caption && (
                      <figcaption style={{ fontSize: '11.5px', color: '#64748B', marginTop: '4px' }}>
                        {photo.caption}
                      </figcaption>
                    )}
                  </figure>
                ))}
              </div>
            )}

            <p style={{ fontSize: '14px', color: '#334155', lineHeight: 1.7, margin: '0 0 18px', whiteSpace: 'pre-line' }}>
              {selectedInternal.content}
            </p>

            <button
              type="button"
              onClick={() => setSelectedInternal(null)}
              style={{
                width: '100%',
                minHeight: '44px',
                borderRadius: '10px',
                border: '1px solid #E2E6EC',
                background: '#F8FAFC',
                color: '#0F172A',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS KIRIMAN SENDIRI */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDeleteTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '400px',
              background: '#FFFFFF',
              borderRadius: '14px',
              padding: '20px',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 700, color: '#0F172A' }}>
              Hapus Tulisan?
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#475569', lineHeight: 1.5 }}>
              Tulisan <strong>"{deleteTarget.title}"</strong> akan dihapus secara permanen.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                style={{
                  minHeight: '40px',
                  padding: '0 14px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#334155',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                style={{
                  minHeight: '40px',
                  padding: '0 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#DC2626',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {deleteMutation.isPending ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
