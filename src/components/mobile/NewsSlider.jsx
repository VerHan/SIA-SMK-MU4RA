/* ============================================================
   NewsSlider.jsx — Pengumuman & Berita Sekolah (Real API Data)
   Zero external Unsplash URLs, zero floating pill badges,
   zero dead clicks — tapping opens full announcement sheet.
   ============================================================ */

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getNews } from '../../services/api';

function formatNewsDate(dateStr) {
  if (!dateStr) return '';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function NewsSlider({ news: propNews }) {
  const [selectedItem, setSelectedItem] = useState(null);

  const { data: fetchedNews = [], isLoading } = useQuery({
    queryKey: ['mobile-news'],
    queryFn: getNews,
    enabled: !Array.isArray(propNews) || propNews.length === 0,
    staleTime: 2 * 60 * 1000,
  });

  const items = (Array.isArray(propNews) && propNews.length > 0 ? propNews : fetchedNews).slice(0, 3);

  return (
    <section>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '10px',
          padding: '0 2px',
        }}
      >
        <h2 style={{ fontSize: '14px', fontWeight: 600, color: '#334155', margin: 0 }}>
          Berita & Pengumuman
        </h2>
        {items.length > 0 && (
          <span style={{ fontSize: '12px', color: '#64748B', fontVariantNumeric: 'tabular-nums' }}>
            {items.length} terbaru
          </span>
        )}
      </div>

      <div className="sia-client-surface" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '20px 18px', color: '#64748B', fontSize: '13px' }}>
            Memuat pengumuman sekolah...
          </div>
        ) : items.length === 0 ? (
          <div style={{ padding: '20px 18px', color: '#64748B', fontSize: '13px' }}>
            Belum ada berita atau pengumuman aktif saat ini.
          </div>
        ) : (
          items.map((item, idx) => (
            <button
              key={item.id || idx}
              type="button"
              onClick={() => setSelectedItem(item)}
              style={{
                width: '100%',
                minHeight: '64px',
                padding: '14px 18px',
                background: 'transparent',
                border: 'none',
                borderBottom: idx < items.length - 1 ? '1px solid #EEF1F5' : 'none',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '12px',
                textAlign: 'left',
                cursor: 'pointer',
                transition: 'background-color 150ms ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#F8FAFC'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: '12px',
                    color: '#64748B',
                    marginBottom: '3px',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span>{item.category || 'Informasi'}</span>
                  {item.date && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>{formatNewsDate(item.date)}</span>
                    </>
                  )}
                </div>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0F172A',
                    lineHeight: 1.35,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {item.title}
                </div>
                {(item.summary || item.excerpt) && (
                  <div
                    style={{
                      fontSize: '12.5px',
                      color: '#64748B',
                      marginTop: '3px',
                      lineHeight: 1.4,
                      display: '-webkit-box',
                      WebkitLineClamp: 1,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.summary || item.excerpt}
                  </div>
                )}
              </div>

              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#94A3B8"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ flexShrink: 0, marginTop: '4px' }}
                aria-hidden="true"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          ))
        )}
      </div>

      {/* Announcement Detail Modal / Sheet */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="news-detail-title"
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
              maxWidth: '520px',
              maxHeight: '82vh',
              overflowY: 'auto',
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E2E6EC',
              padding: '22px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
              <div style={{ fontSize: '12.5px', color: '#64748B', fontVariantNumeric: 'tabular-nums' }}>
                <span>{selectedItem.category || 'Informasi'}</span>
                {selectedItem.date && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{formatNewsDate(selectedItem.date)}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Tutup pengumuman"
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
              id="news-detail-title"
              style={{
                fontSize: '18px',
                fontWeight: 700,
                color: '#0F172A',
                lineHeight: 1.35,
                margin: '0 0 12px',
                textWrap: 'balance',
              }}
            >
              {selectedItem.title}
            </h3>

            {selectedItem.image && !String(selectedItem.image).includes('unsplash.com') && (
              <div
                style={{
                  width: '100%',
                  height: '180px',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  marginBottom: '14px',
                  background: '#F1F5F9',
                }}
              >
                <img
                  src={selectedItem.image}
                  alt={selectedItem.title}
                  referrerPolicy="no-referrer"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }}
                />
              </div>
            )}

            <p style={{ fontSize: '14px', color: '#334155', lineHeight: 1.65, margin: '0 0 18px', whiteSpace: 'pre-line' }}>
              {selectedItem.content || selectedItem.summary || selectedItem.excerpt || 'Informasi resmi SMK Muhammadiyah 04 Bangsri.'}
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
