/* ============================================================
   ProgramKeahlianSection.jsx — Showcase 4 Program Keahlian
   Tema biru institusional terang & bersih (tanpa latar hitam),
   dengan tab filter interaktif dan sorotan kompetensi yang jelas.
   ============================================================ */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { JURUSAN_LIST } from '../../config/constants';
import ScrollReveal from '../shared/ScrollReveal';

function stripLeadingEmoji(text = '') {
  return String(text).replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\s]+/u, '').trim();
}

export default function ProgramKeahlianSection({
  titlePrefix = 'Keahlian Presisi untuk',
  titleAccent = 'Masa Depan Industri',
  subtitle = 'Empat bidang kejuruan unggulan dengan kurikulum berbasis industri modern, fasilitas bengkel standar APM, dan sertifikasi kompetensi nasional.',
}) {
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState('all');

  const visibleMajors =
    selectedId === 'all'
      ? JURUSAN_LIST
      : JURUSAN_LIST.filter((item) => item.id === selectedId);

  return (
    <section
      style={{
        background: 'linear-gradient(180deg, #EFF6FF 0%, #F8FAFC 45%, #FFFFFF 100%)',
        color: '#0F172A',
        padding: 'clamp(4.5rem, 7.5vw, 7rem) var(--space-6)',
        borderTop: '1px solid #DBEAFE',
        borderBottom: '1px solid #DBEAFE',
      }}
    >
      <div style={{ maxWidth: 'var(--max-content-width)', margin: '0 auto' }}>
        {/* Header Section */}
        <div style={{ textAlign: 'center', marginBottom: 'clamp(2.25rem, 4.5vw, 3.25rem)' }}>
          <ScrollReveal animation="slide-up" duration={900}>
            <p
              style={{
                margin: '0 0 0.65rem',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: '#1D4ED8',
                letterSpacing: '0.06em',
              }}
            >
              Program Keahlian Unggulan
            </p>
            <h2
              style={{
                margin: '0 auto 0.9rem',
                maxWidth: '720px',
                fontSize: 'clamp(1.85rem, 3.8vw, 2.75rem)',
                fontWeight: 800,
                lineHeight: 1.15,
                letterSpacing: '-0.03em',
                color: '#0F172A',
                textWrap: 'balance',
              }}
            >
              {titlePrefix} <span style={{ color: '#1D4ED8' }}>{titleAccent}</span>.
            </h2>
            <p
              style={{
                margin: '0 auto',
                maxWidth: '640px',
                fontSize: '0.98rem',
                lineHeight: 1.65,
                color: '#475569',
              }}
            >
              {subtitle}
            </p>
          </ScrollReveal>

          {/* Interactive Filter Segmented Bar */}
          <div
            role="tablist"
            aria-label="Filter Program Keahlian"
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: '6px',
              marginTop: '1.75rem',
              padding: '5px',
              background: '#FFFFFF',
              border: '1px solid #DBEAFE',
              borderRadius: '12px',
            }}
          >
            {[
              { id: 'all', label: 'Semua Jurusan (4)' },
              ...JURUSAN_LIST.map((j) => ({ id: j.id, label: j.shortName })),
            ].map((tab) => {
              const isActive = selectedId === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedId(tab.id)}
                  style={{
                    minHeight: '40px',
                    padding: '0 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: isActive ? '#1D4ED8' : 'transparent',
                    color: isActive ? '#FFFFFF' : '#334155',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    transition: 'background-color 160ms ease, color 160ms ease',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Highlighted Major Showcase Cards (Clean White Surface on Blue-Tinted Canvas) */}
        <div style={{ display: 'grid', gap: 'clamp(1.75rem, 3.5vw, 2.5rem)' }}>
          {visibleMajors.map((jurusan) => {
            const origIndex = JURUSAN_LIST.findIndex((item) => item.id === jurusan.id);
            const isImageLeft = origIndex % 2 === 1;
            const certText = stripLeadingEmoji(jurusan.certBadge || 'Standar Kompetensi BNSP');
            const employmentText = stripLeadingEmoji(jurusan.employmentRate || '94% Siap Kerja');

            return (
              <ScrollReveal key={jurusan.id} animation="slide-up" duration={850}>
                <article
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
                    alignItems: 'stretch',
                    background: '#FFFFFF',
                    borderRadius: '20px',
                    border: '1px solid #DBEAFE',
                    overflow: 'hidden',
                    boxShadow: '0 10px 30px -12px rgba(29, 78, 216, 0.12)',
                  }}
                >
                  {/* Kolom Informasi & Kompetensi */}
                  <div
                    style={{
                      order: isImageLeft ? 2 : 1,
                      padding: 'clamp(1.75rem, 3.5vw, 2.75rem)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '1.5rem',
                    }}
                  >
                    <div>
                      {/* Metadata unboxed dengan separator tipis */}
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          color: '#1D4ED8',
                          marginBottom: '0.75rem',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <span>0{origIndex + 1}</span>
                        <span aria-hidden="true" style={{ color: '#93C5FD' }}>·</span>
                        <span>{jurusan.badge}</span>
                        <span aria-hidden="true" style={{ color: '#93C5FD' }}>·</span>
                        <span style={{ color: '#475569', fontWeight: 500 }}>{certText}</span>
                      </div>

                      <h3
                        style={{
                          margin: '0 0 0.85rem',
                          fontSize: 'clamp(1.45rem, 2.6vw, 2rem)',
                          fontWeight: 800,
                          lineHeight: 1.2,
                          letterSpacing: '-0.025em',
                          color: '#0F172A',
                        }}
                      >
                        {jurusan.name}{' '}
                        <span style={{ color: '#1D4ED8' }}>({jurusan.shortName})</span>
                      </h3>

                      <p
                        style={{
                          margin: '0 0 1.5rem',
                          fontSize: '0.95rem',
                          lineHeight: 1.7,
                          color: '#475569',
                        }}
                      >
                        {jurusan.description}
                      </p>

                      {/* Fokus Kompetensi */}
                      <div>
                        <div
                          style={{
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            color: '#1E3A8A',
                            marginBottom: '0.75rem',
                          }}
                        >
                          Fokus Kompetensi Utama
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                            gap: '8px',
                          }}
                        >
                          {jurusan.highlights.map((item, idx) => (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px',
                                padding: '10px 12px',
                                background: '#F8FAFF',
                                border: '1px solid #DBEAFE',
                                borderRadius: '10px',
                                fontSize: '0.84rem',
                                fontWeight: 600,
                                color: '#0F172A',
                                lineHeight: 1.35,
                              }}
                            >
                              <svg
                                width="15"
                                height="15"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#1D4ED8"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                style={{ flexShrink: 0 }}
                                aria-hidden="true"
                              >
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                              <span>{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Aksi & Rasio Serapan */}
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        paddingTop: '1rem',
                        borderTop: '1px solid #EFF6FF',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => navigate('/ppdb')}
                        className="hero-cta-primary"
                        style={{ minHeight: '44px', padding: '0 22px', fontSize: '0.88rem' }}
                      >
                        <span>Daftar Jurusan {jurusan.shortName}</span>
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M5 12h14" />
                          <path d="m12 5 7 7-7 7" />
                        </svg>
                      </button>

                      <span
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          color: '#1E40AF',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {employmentText}
                      </span>
                    </div>
                  </div>

                  {/* Kolom Foto Praktik — Full-Bleed dengan Scrim Biru Navy Terukur */}
                  <div
                    style={{
                      order: isImageLeft ? 1 : 2,
                      position: 'relative',
                      minHeight: '320px',
                      background: '#EFF6FF',
                      overflow: 'hidden',
                    }}
                  >
                    <img
                      src={jurusan.image}
                      alt={`Kegiatan Praktik Siswa ${jurusan.name}`}
                      referrerPolicy="no-referrer"
                      style={{
                        width: '100%',
                        height: '100%',
                        minHeight: '320px',
                        objectFit: 'cover',
                        display: 'block',
                        transition: 'transform 500ms cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'scale(1.03)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'scale(1)';
                      }}
                    />

                    {/* Scrim biru tua terukur di sisi bawah agar teks terbaca jelas tanpa kotak hitam */}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 'auto 0 0 0',
                        padding: '3rem 1.5rem 1.35rem',
                        background:
                          'linear-gradient(180deg, rgba(15, 37, 74, 0) 0%, rgba(15, 37, 74, 0.86) 100%)',
                        color: '#FFFFFF',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: '#BFDBFE',
                          marginBottom: '2px',
                        }}
                      >
                        Fasilitas Praktik · {jurusan.shortName}
                      </div>
                      <div
                        style={{
                          fontSize: '0.96rem',
                          fontWeight: 700,
                          color: '#FFFFFF',
                        }}
                      >
                        Laboratorium & Bengkel {jurusan.name}
                      </div>
                    </div>
                  </div>
                </article>
              </ScrollReveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
