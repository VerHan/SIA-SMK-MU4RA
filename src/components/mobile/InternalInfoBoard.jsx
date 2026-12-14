/* ============================================================
   InternalInfoBoard.jsx — Papan Info Internal Khusus Client SIA
   Hanya menampilkan berita/edaran bertag Internal SIA (0% bocor
   ke Website Profil publik).
   - variant="featured" (default di Beranda Guru): Kartu besar
     bergambar, tag kategori, tanggal, & slider/navigasi antar info.
   - variant="compact" (di halaman Wali Murid): Daftar ringkas.
   ============================================================ */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getInternalNews } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { EDITORIAL_AUDIENCE_OPTIONS } from '../../config/constants';

function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getAudienceShortLabel(value) {
  const found = EDITORIAL_AUDIENCE_OPTIONS.find((o) => o.value === value);
  if (!found) return 'Internal SIA';
  if (value === 'guru_staff') return 'Khusus Guru & Staff';
  if (value === 'guru_siswa') return 'Guru & Siswa/Wali';
  return 'Semua Warga Sekolah';
}

export default function InternalInfoBoard({
  variant = 'featured',
  maxItems = 5,
  hideWhenEmpty = false,
}) {
  const navigate = useNavigate();
  const { hasCapability, isGuardian } = useAuth();
  const [selectedItem, setSelectedItem] = useState(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const canPublishInternal = hasCapability('canPublishInternalNews');

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['internal-news'],
    queryFn: () => getInternalNews(),
    staleTime: 60 * 1000,
  });

  if (hideWhenEmpty && !isLoading && items.length === 0) {
    return null;
  }

  const visibleItems = items.slice(0, maxItems);
  const safeIndex = visibleItems.length > 0 ? Math.min(activeIndex, visibleItems.length - 1) : 0;
  const activeItem = visibleItems[safeIndex] || null;

  const goPrev = (e) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev <= 0 ? visibleItems.length - 1 : prev - 1));
  };

  const goNext = (e) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev >= visibleItems.length - 1 ? 0 : prev + 1));
  };

  return (
    <section>
      {/* Section Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '10px',
          padding: '0 2px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <h2 style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F254A', margin: 0 }}>
            Berita Internal Sekolah
          </h2>
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              color: '#0F766E',
              background: '#F0FDFA',
              border: '1px solid #99F6E4',
              padding: '2px 7px',
              borderRadius: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            Internal SIA
          </span>
        </div>

        {!isGuardian && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {canPublishInternal && (
              <button
                type="button"
                onClick={() => navigate('/app/berita-kegiatan?tab=tulis&mode=internal')}
                style={{
                  background: '#F0FDFA',
                  border: '1px solid #99F6E4',
                  borderRadius: '7px',
                  padding: '4px 9px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  color: '#0F766E',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                + Buat
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/app/berita-kegiatan?tab=internal')}
              style={{
                background: 'transparent',
                border: 'none',
                padding: '4px 2px',
                fontSize: '12.5px',
                fontWeight: 600,
                color: '#1D4ED8',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Lihat Semua
            </button>
          </div>
        )}
      </div>

      {/* ========================================================
          FEATURED VARIANT (BESAR, BERGAMBAR, TAG & TANGGAL)
          ======================================================== */}
      {variant === 'featured' ? (
        <div
          className="sia-client-surface"
          style={{
            overflow: 'hidden',
            borderRadius: '16px',
            borderColor: '#DCE3EC',
            boxShadow: '0 4px 16px -8px rgba(15, 37, 74, 0.1)',
          }}
        >
          {isLoading ? (
            <div style={{ padding: '28px 20px', color: '#64748B', fontSize: '13.5px', textAlign: 'center' }}>
              Memuat berita internal sekolah...
            </div>
          ) : !activeItem ? (
            <div
              style={{
                padding: '24px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F254A' }}>
                Belum ada pengumuman internal aktif
              </div>
              <p style={{ margin: 0, fontSize: '13px', color: '#64748B', lineHeight: 1.5 }}>
                Undangan rapat dinas, edaran kurikulum, dan info kesiswaan internal sekolah akan tampil di sini.
              </p>
              {canPublishInternal && (
                <button
                  type="button"
                  onClick={() => navigate('/app/berita-kegiatan?tab=tulis&mode=internal')}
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
                  }}
                >
                  + Tulis Info Internal Pertama
                </button>
              )}
            </div>
          ) : (
            <div>
              {/* Clickable Featured Story Surface */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setSelectedItem(activeItem)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedItem(activeItem);
                  }
                }}
                style={{ cursor: 'pointer' }}
              >
                {/* Cover Image Area */}
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    height: 'clamp(172px, 34vw, 216px)',
                    background: '#0F254A',
                    overflow: 'hidden',
                  }}
                >
                  <img
                    src={activeItem.image || '/images/gedung_sekolah.jpg'}
                    alt={activeItem.title}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                    onError={(e) => {
                      e.currentTarget.src = '/images/gedung_sekolah.jpg';
                    }}
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background:
                        'linear-gradient(180deg, rgba(15, 37, 74, 0.06) 0%, rgba(15, 37, 74, 0.25) 100%)',
                      pointerEvents: 'none',
                    }}
                  />
                  {activeItem.gallery?.length > 1 && (
                    <span
                      style={{
                        position: 'absolute',
                        right: '12px',
                        bottom: '10px',
                        padding: '3px 9px',
                        borderRadius: '6px',
                        background: 'rgba(15, 23, 42, 0.78)',
                        color: '#FFFFFF',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      {activeItem.gallery.length} Foto
                    </span>
                  )}
                </div>

                {/* Story Details: Tag + Date + Title + Excerpt */}
                <div style={{ padding: '16px 18px 18px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      marginBottom: '9px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 700,
                          color: '#0F766E',
                          background: '#F0FDFA',
                          border: '1px solid #99F6E4',
                          padding: '3px 9px',
                          borderRadius: '6px',
                        }}
                      >
                        {activeItem.category || 'Info Internal'}
                      </span>
                      {activeItem.pinned && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            color: '#1D4ED8',
                            background: '#EFF6FF',
                            border: '1px solid #BFDBFE',
                            padding: '2px 8px',
                            borderRadius: '6px',
                          }}
                        >
                          Disematkan
                        </span>
                      )}
                    </div>

                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#64748B',
                        fontVariantNumeric: 'tabular-nums',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                      {formatShortDate(activeItem.date)}
                    </span>
                  </div>

                  <h3
                    style={{
                      margin: '0 0 6px',
                      fontSize: '16.5px',
                      fontWeight: 800,
                      color: '#0F172A',
                      lineHeight: 1.35,
                      letterSpacing: '-0.015em',
                    }}
                  >
                    {activeItem.title}
                  </h3>

                  <p
                    style={{
                      margin: '0 0 12px',
                      fontSize: '13.5px',
                      color: '#475569',
                      lineHeight: 1.55,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {activeItem.excerpt || activeItem.content}
                  </p>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      fontSize: '12px',
                      paddingTop: '10px',
                      borderTop: '1px solid #F1F5F9',
                    }}
                  >
                    <span
                      style={{
                        color: '#64748B',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      <strong style={{ color: '#334155' }}>{activeItem.authorRoleLabel || activeItem.author}</strong> · {getAudienceShortLabel(activeItem.audience)}
                    </span>
                    <span style={{ color: '#1D4ED8', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      Baca Detail →
                    </span>
                  </div>
                </div>
              </div>

              {/* Clean Pager Strip when multiple internal notices exist */}
              {visibleItems.length > 1 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '10px 18px',
                    background: '#F8FAFC',
                    borderTop: '1px solid #EEF1F5',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {visibleItems.map((it, idx) => (
                      <button
                        key={it.id || idx}
                        type="button"
                        aria-label={`Info internal ${idx + 1}`}
                        onClick={() => setActiveIndex(idx)}
                        style={{
                          width: idx === safeIndex ? '20px' : '7px',
                          height: '7px',
                          borderRadius: '4px',
                          border: 'none',
                          padding: 0,
                          background: idx === safeIndex ? '#1D4ED8' : '#CBD5E1',
                          cursor: 'pointer',
                          transition: 'width 180ms ease, background-color 180ms ease',
                        }}
                      />
                    ))}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '11.5px', color: '#64748B', fontVariantNumeric: 'tabular-nums', marginRight: '4px' }}>
                      {safeIndex + 1} / {visibleItems.length}
                    </span>
                    <button
                      type="button"
                      onClick={goPrev}
                      aria-label="Info sebelumnya"
                      style={{
                        width: '30px',
                        height: '30px',
                        borderRadius: '8px',
                        border: '1px solid #CBD5E1',
                        background: '#FFFFFF',
                        color: '#334155',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="15 18 9 12 15 6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      aria-label="Info berikutnya"
                      style={{
                        width: '30px',
                        height: '30px',
                        borderRadius: '8px',
                        border: '1px solid #CBD5E1',
                        background: '#FFFFFF',
                        color: '#334155',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ========================================================
           COMPACT VARIANT (UNTUK HALAMAN WALI MURID)
           ======================================================== */
        <div
          className="sia-client-surface"
          style={{
            overflow: 'hidden',
            borderLeft: '3px solid #0F766E',
          }}
        >
          {isLoading ? (
            <div style={{ padding: '18px', color: '#64748B', fontSize: '13px' }}>
              Memuat info internal sekolah...
            </div>
          ) : (
            visibleItems.map((item, idx) => (
              <button
                key={item.id || idx}
                type="button"
                onClick={() => setSelectedItem(item)}
                style={{
                  width: '100%',
                  minHeight: '64px',
                  padding: '14px 18px',
                  background: item.pinned ? '#F8FFFE' : 'transparent',
                  border: 'none',
                  borderBottom: idx < visibleItems.length - 1 ? '1px solid #EEF1F5' : 'none',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '12px',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '11.5px', color: '#0F766E', fontWeight: 600, marginBottom: '3px' }}>
                    {item.category || 'Info Internal'}
                    {item.date && <span style={{ color: '#64748B', fontWeight: 500 }}> · {formatShortDate(item.date)}</span>}
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#0F172A', lineHeight: 1.35 }}>
                    {item.title}
                  </div>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: '4px' }}>
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            ))
          )}
        </div>
      )}

      {/* Detail Sheet / Modal */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="internal-info-title"
          onClick={() => setSelectedItem(null)}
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
              maxWidth: '540px',
              maxHeight: '84vh',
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
                <span style={{ fontSize: '12px', color: '#475569', fontWeight: 600 }}>
                  {selectedItem.category}
                </span>
                {selectedItem.date && (
                  <span style={{ fontSize: '12px', color: '#64748B', fontVariantNumeric: 'tabular-nums' }}>
                    · {formatShortDate(selectedItem.date)}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Tutup info internal"
                className="sia-client-icon-btn"
                style={{ margin: '-10px -10px 0 0' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <h3
              id="internal-info-title"
              style={{
                fontSize: '18px',
                fontWeight: 700,
                color: '#0F172A',
                lineHeight: 1.35,
                margin: '0 0 8px',
              }}
            >
              {selectedItem.title}
            </h3>

            <div style={{ fontSize: '12.5px', color: '#64748B', marginBottom: '14px' }}>
              Dari <strong style={{ color: '#334155' }}>{selectedItem.author}</strong> ({selectedItem.authorRoleLabel}) · Target: {getAudienceShortLabel(selectedItem.audience)}
              {selectedItem.expiresAt ? ` · Berlaku s.d. ${formatShortDate(selectedItem.expiresAt)}` : ''}
            </div>

            {Array.isArray(selectedItem.gallery) && selectedItem.gallery.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                  gap: '10px',
                  marginBottom: '14px',
                }}
              >
                {selectedItem.gallery.map((photo, idx) => (
                  <figure key={idx} style={{ margin: 0 }}>
                    <img
                      src={photo.url}
                      alt={photo.caption || selectedItem.title}
                      style={{
                        width: '100%',
                        height: '165px',
                        objectFit: 'cover',
                        borderRadius: '10px',
                        border: '1px solid #E2E8F0',
                        display: 'block',
                      }}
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
              {selectedItem.content}
            </p>

            <button
              type="button"
              onClick={() => setSelectedItem(null)}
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
    </section>
  );
}
