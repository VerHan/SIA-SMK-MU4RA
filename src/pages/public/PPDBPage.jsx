/* ============================================================
   PPDBPage.jsx — Formulir Pendaftaran Siswa Baru (Satu Pintu)
   Minimalist, teen-friendly, anti-AI-slop, auto-download PDF,
   one-time QR packet, zero NIK/NISN/Email friction.
   ============================================================ */

import { useEffect, useMemo, useRef, useState } from 'react';
import { getPPDBPublicConfig, submitPPDB } from '../../services/api';
import {
  buildCommitteeWhatsappUrl,
  buildWhatsappReminderUrl,
  downloadPpdbPacketPdf,
  formatRupiah,
} from '../../utils/ppdbPacketPdf';
import PpdbDocumentSheet from '../../components/shared/PpdbDocumentSheet';
import ppdbFormIllustration from '../../assets/images/ppdb_student_form_1797248494120.jpg';
import ppdbSuccessIllustration from '../../assets/images/ppdb_student_success_v2_1797248520688.jpg';

const MAJOR_DESCRIPTIONS = {
  TKR: 'Perawatan mesin, kelistrikan, dan servis kendaraan ringan roda empat.',
  TSM: 'Servis motor injeksi, sistem kelistrikan, dan teknologi sepeda motor.',
  TITL: 'Instalasi listrik bangunan, otomasi industri, dan sistem tenaga.',
  DKV: 'Desain grafis, fotografi, video kreatif, dan branding digital.',
};

const TRACK_OPTIONS = [
  { value: 'Reguler', label: 'Reguler', hint: 'Jalur umum untuk seluruh lulusan SMP / MTs.' },
  { value: 'Prestasi', label: 'Prestasi', hint: 'Memiliki piagam lomba akademik, olahraga, atau seni.' },
  { value: 'Beasiswa', label: 'Beasiswa / KIP', hint: 'Pemegang kartu KIP, PKH, atau surat keterangan tidak mampu.' },
];

const INITIAL_FORM = {
  name: '',
  gender: 'L',
  schoolOrigin: '',
  majorChoice: 'TKR',
  track: 'Reguler',
  phoneStudent: '',
  phoneParent: '',
  address: '',
  challengeAnswer: '',
  website: '', // honeypot anti-bot
};

function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function PrintIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  );
}

function ShareNoteIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

const inputBaseStyle = {
  width: '100%',
  minHeight: '48px',
  padding: '12px 14px',
  borderRadius: '10px',
  border: '1px solid #CBD5E1',
  background: '#FFFFFF',
  color: '#0F172A',
  fontSize: '16px',
  lineHeight: 1.4,
  outline: 'none',
  transition: 'border-color 150ms ease, box-shadow 150ms ease',
};

const labelBaseStyle = {
  display: 'block',
  fontSize: '0.875rem',
  fontWeight: 600,
  color: '#1E293B',
  marginBottom: '6px',
};

export default function PPDBPage() {
  const [config, setConfig] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedPacket, setSubmittedPacket] = useState(null);
  const [autoDownloadState, setAutoDownloadState] = useState('idle'); // idle | downloading | done | failed
  const [hasSavedPacket, setHasSavedPacket] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const autoDownloadTimerRef = useRef(null);

  const loadConfig = async () => {
    setLoadingConfig(true);
    const data = await getPPDBPublicConfig();
    if (data && !data.error) {
      setConfig(data);
    }
    setLoadingConfig(false);
  };

  useEffect(() => {
    loadConfig();
    return () => {
      if (autoDownloadTimerRef.current) clearTimeout(autoDownloadTimerRef.current);
    };
  }, []);

  // Warn student before closing tab if they registered but haven't confirmed saving
  useEffect(() => {
    if (!submittedPacket || hasSavedPacket) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [submittedPacket, hasSavedPacket]);

  const majorsList = useMemo(() => {
    const map = config?.ppdbFeesByMajor || {
      TKR: { majorCode: 'TKR', majorName: 'Teknik Kendaraan Ringan', items: [], paymentNote: '' },
      TSM: { majorCode: 'TSM', majorName: 'Teknik Sepeda Motor', items: [], paymentNote: '' },
      TITL: { majorCode: 'TITL', majorName: 'Teknik Instalasi Tenaga Listrik', items: [], paymentNote: '' },
      DKV: { majorCode: 'DKV', majorName: 'Desain Komunikasi Visual', items: [], paymentNote: '' },
    };
    return Object.entries(map).map(([code, data]) => {
      const items = Array.isArray(data?.items) ? data.items : [];
      const totalAmount = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      return {
        code,
        name: data?.majorName || code,
        description: MAJOR_DESCRIPTIONS[code] || '',
        items,
        paymentNote: data?.paymentNote || '',
        totalAmount,
      };
    });
  }, [config]);

  const selectedMajor = useMemo(
    () => majorsList.find((m) => m.code === form.majorChoice) || majorsList[0],
    [majorsList, form.majorChoice]
  );

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errorMsg) setErrorMsg('');
  };

  const triggerPdfDownload = async (packet, isAuto = false) => {
    if (!packet?.record) return;
    if (isAuto) setAutoDownloadState('downloading');
    try {
      await downloadPpdbPacketPdf({
        record: packet.record,
        feeBreakdown: packet.feeBreakdown,
        ppdbMeta: packet.ppdbMeta,
        packetToken: packet.packetToken,
      });
      setHasSavedPacket(true);
      setAutoDownloadState('done');
    } catch {
      setAutoDownloadState('failed');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (form.name.trim().length < 3) {
      setErrorMsg('Tuliskan nama lengkap calon siswa minimal 3 huruf.');
      return;
    }
    if (form.schoolOrigin.trim().length < 3) {
      setErrorMsg('Tuliskan asal sekolah (SMP / MTs) dengan jelas.');
      return;
    }
    if (form.phoneStudent.trim().length < 9 || form.phoneParent.trim().length < 9) {
      setErrorMsg('Pastikan nomor WhatsApp siswa dan orang tua sudah lengkap.');
      return;
    }
    if (form.address.trim().length < 6) {
      setErrorMsg('Tuliskan alamat rumah singkat (minimal nama desa dan kecamatan).');
      return;
    }
    if (!form.challengeAnswer.trim()) {
      setErrorMsg('Jawab pertanyaan hitung sederhana di bagian bawah formulir terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    const result = await submitPPDB({
      name: form.name.trim(),
      gender: form.gender,
      schoolOrigin: form.schoolOrigin.trim(),
      majorChoice: form.majorChoice,
      track: form.track,
      phoneStudent: form.phoneStudent.trim(),
      phoneParent: form.phoneParent.trim(),
      address: form.address.trim(),
      website: form.website,
      challengeToken: config?.challenge?.token || '',
      challengeAnswer: form.challengeAnswer.trim(),
    });
    setSubmitting(false);

    if (result?.nextChallenge) {
      setConfig((prev) => (prev ? { ...prev, challenge: result.nextChallenge } : prev));
    }

    if (!result?.success || !result?.record) {
      setErrorMsg(result?.error || 'Pendaftaran belum berhasil dikirim. Silakan cek kembali isianmu.');
      if (result?.nextChallenge) {
        setForm((prev) => ({ ...prev, challengeAnswer: '' }));
      }
      return;
    }

    const packet = {
      record: result.record,
      packetToken: result.packetToken || null,
      feeBreakdown: result.feeBreakdown || null,
      ppdbMeta: result.ppdbMeta || {
        ppdbYear: config?.ppdbYear || '2026/2027',
        ppdbContactWhatsapp: config?.ppdbContactWhatsapp,
        ppdbAcceptanceNote: config?.ppdbAcceptanceNote,
        ppdbRequirements: config?.ppdbRequirements,
      },
    };

    setSubmittedPacket(packet);
    setHasSavedPacket(false);
    setConfirmReset(false);
    setAutoDownloadState('downloading');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Auto-download real PDF packet so students never lose their barcode
    autoDownloadTimerRef.current = setTimeout(() => {
      triggerPdfDownload(packet, true);
    }, 650);
  };

  const handleResetForm = () => {
    setSubmittedPacket(null);
    setHasSavedPacket(false);
    setConfirmReset(false);
    setAutoDownloadState('idle');
    setErrorMsg('');
    setForm(INITIAL_FORM);
    loadConfig();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const committeeWaUrl = buildCommitteeWhatsappUrl(
    config?.ppdbContactWhatsapp || '085225678900',
    'Halo Panitia PPDB SMK Muhammadiyah 04 Bangsri, saya ingin bertanya tentang pendaftaran siswa baru.'
  );

  // ============================================================
  // VIEW 1: SUCCESS SCREEN WITH AUTO-DOWNLOAD PDF & ONE-TIME QR
  // ============================================================
  if (submittedPacket) {
    const waReminderUrl = buildWhatsappReminderUrl({
      record: submittedPacket.record,
      ppdbMeta: submittedPacket.ppdbMeta,
      feeBreakdown: submittedPacket.feeBreakdown,
    });

    return (
      <div style={{ background: '#F8FAFC', minHeight: '85vh', padding: 'clamp(2rem, 4vw, 3.5rem) 1rem 4.5rem' }}>
        <div style={{ maxWidth: '880px', margin: '0 auto' }}>
          {/* Guided Success Header Card (hidden on print) */}
          <div
            className="ppdb-no-print"
            style={{
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '16px',
              padding: 'clamp(1.5rem, 4vw, 2.5rem)',
              marginBottom: '24px',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '24px',
                alignItems: 'center',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#1D4ED8',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    marginBottom: '8px',
                  }}
                >
                  Pendaftaran Berhasil Tercatat
                </div>
                <h1
                  style={{
                    margin: '0 0 10px',
                    fontSize: 'clamp(1.5rem, 3vw, 2rem)',
                    fontWeight: 800,
                    color: '#0F254A',
                    letterSpacing: '-0.025em',
                    lineHeight: 1.2,
                  }}
                >
                  Selamat, {submittedPacket.record.name}
                </h1>
                <p style={{ margin: '0 0 16px', fontSize: '0.94rem', color: '#475569', lineHeight: 1.65 }}>
                  Data pendaftaranmu sudah masuk ke database sekolah. Simpan nomor pendaftaran dan file berkas PDF di bawah ini untuk daftar ulang.
                </p>

                {/* Registration Number Strip */}
                <div
                  style={{
                    background: '#F8FAFC',
                    border: '1px solid #DBEAFE',
                    borderRadius: '12px',
                    padding: '14px 16px',
                    marginBottom: '14px',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', color: '#64748B', fontWeight: 600 }}>
                    Nomor Pendaftaran Kamu
                  </div>
                  <div
                    style={{
                      fontSize: '1.65rem',
                      fontWeight: 800,
                      color: '#1D4ED8',
                      fontFamily: 'monospace',
                      fontVariantNumeric: 'tabular-nums',
                      letterSpacing: '0.03em',
                      marginTop: '2px',
                    }}
                  >
                    {submittedPacket.record.regNumber}
                  </div>
                </div>

                {/* Auto-Download Feedback */}
                <div style={{ fontSize: '0.84rem', color: autoDownloadState === 'failed' ? '#B45309' : '#0F766E', fontWeight: 600 }}>
                  {autoDownloadState === 'downloading' && 'Berkas PDF resmi sedang diunduh otomatis ke perangkatmu...'}
                  {autoDownloadState === 'done' && 'Berkas PDF resmi sudah terunduh otomatis. Cek folder Unduhan (Downloads) di HP atau laptopmu.'}
                  {autoDownloadState === 'failed' && 'Unduhan otomatis diblokir browser. Tekan tombol "Unduh Berkas PDF" di bawah untuk menyimpan berkas.'}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <img
                  src={ppdbSuccessIllustration}
                  alt="Ilustrasi siswa menerima berkas pendaftaran PPDB"
                  style={{
                    width: '100%',
                    maxWidth: '300px',
                    borderRadius: '12px',
                    objectFit: 'contain',
                  }}
                />
              </div>
            </div>

            {/* One-Time Privacy Warning */}
            <div
              role="note"
              style={{
                marginTop: '20px',
                padding: '14px 16px',
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderLeft: '4px solid #D97706',
                borderRadius: '10px',
                fontSize: '0.86rem',
                color: '#78350F',
                lineHeight: 1.6,
              }}
            >
              <strong style={{ color: '#92400E', display: 'block', marginBottom: '4px' }}>
                Penting — Simpan Berkas Sebelum Menutup Halaman Ini
              </strong>
              Demi menjaga privasi datamu, QR barcode dan halaman berkas ini hanya muncul satu kali setelah mendaftar (QR aktif 30 menit untuk diunduh dari HP lain). Jika lupa menyimpan atau belum sempat mencetak, cukup ingat <strong>Nomor Pendaftaran</strong> atau <strong>Nama Lengkapmu</strong> — Panitia di sekolah bisa mencetakkan salinan resmi kapan saja.
            </div>

            {/* Primary & Secondary Action Bar */}
            <div
              style={{
                marginTop: '20px',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '10px',
              }}
            >
              <button
                type="button"
                onClick={() => triggerPdfDownload(submittedPacket, false)}
                style={{
                  minHeight: '48px',
                  padding: '0 22px',
                  borderRadius: '10px',
                  background: '#1D4ED8',
                  color: '#FFFFFF',
                  border: '1px solid #1D4ED8',
                  fontSize: '0.92rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                }}
              >
                <DownloadIcon />
                Unduh Berkas PDF
              </button>

              <button
                type="button"
                onClick={() => {
                  setHasSavedPacket(true);
                  window.print();
                }}
                style={{
                  minHeight: '48px',
                  padding: '0 20px',
                  borderRadius: '10px',
                  background: '#FFFFFF',
                  color: '#0F254A',
                  border: '1px solid #CBD5E1',
                  fontSize: '0.92rem',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                }}
              >
                <PrintIcon />
                Cetak Dokumen
              </button>

              <a
                href={waReminderUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setHasSavedPacket(true)}
                style={{
                  minHeight: '48px',
                  padding: '0 20px',
                  borderRadius: '10px',
                  background: '#FFFFFF',
                  color: '#0F766E',
                  border: '1px solid #99F6E4',
                  fontSize: '0.92rem',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  textDecoration: 'none',
                }}
              >
                <ShareNoteIcon />
                Simpan Catatan ke WhatsApp
              </a>
            </div>
          </div>

          {/* Unified Official Printable A4 Document Sheet */}
          <PpdbDocumentSheet
            record={submittedPacket.record}
            feeBreakdown={submittedPacket.feeBreakdown}
            ppdbMeta={submittedPacket.ppdbMeta}
            packetToken={submittedPacket.packetToken}
          />

          {/* Safe Reset Bar */}
          <div
            className="ppdb-no-print"
            style={{
              marginTop: '24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: '#475569',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  cursor: 'pointer',
                }}
              >
                Daftarkan Siswa Lain
              </button>
            ) : (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  background: '#FFFFFF',
                  border: '1px solid #FDE68A',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '0.85rem',
                  color: '#78350F',
                }}
              >
                <span>Sudah yakin file PDF atau nomor pendaftaran tersimpan?</span>
                <button
                  type="button"
                  onClick={handleResetForm}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    background: '#1D4ED8',
                    color: '#FFFFFF',
                    fontWeight: 600,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  Ya, Buka Form Baru
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    background: '#F1F5F9',
                    color: '#475569',
                    fontWeight: 600,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  Batal
                </button>
              </div>
            )}

            {committeeWaUrl && (
              <a
                href={committeeWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: '0.86rem', color: '#1D4ED8', fontWeight: 600 }}
              >
                Ada kendala? Hubungi Panitia PPDB
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================
  // VIEW 2: MAIN PUBLIC REGISTRATION PAGE (CLEAN MINIMALIST)
  // ============================================================
  return (
    <div style={{ background: '#F8FAFC', minHeight: '85vh', paddingBottom: '5rem' }}>
      {/* Clean Asymmetric Hero Band */}
      <section
        style={{
          background: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
          padding: 'clamp(2.25rem, 5vw, 3.75rem) 1rem',
        }}
      >
        <div
          style={{
            maxWidth: '1040px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: 'clamp(1.75rem, 4vw, 3.5rem)',
            alignItems: 'center',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: '#1D4ED8',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                marginBottom: '10px',
              }}
            >
              PPDB Tahun Ajaran {config?.ppdbYear || '2026/2027'}
            </div>
            <h1
              style={{
                margin: '0 0 14px',
                fontSize: 'clamp(1.85rem, 3.8vw, 2.65rem)',
                fontWeight: 800,
                color: '#0F254A',
                letterSpacing: '-0.03em',
                lineHeight: 1.15,
              }}
            >
              Daftar Mudah di SMK Muhammadiyah 04 Bangsri
            </h1>
            <p
              style={{
                margin: '0 0 26px',
                fontSize: '0.98rem',
                color: '#475569',
                lineHeight: 1.7,
                maxWidth: '520px',
              }}
            >
              Isi data dasar dalam 2 menit tanpa perlu siapkan NIK atau NISN dulu. Setelah kirim, bukti pendaftaran, surat penerimaan, dan rincian biaya langsung terunduh otomatis.
            </p>

            {/* Clean Typographic 3-Step Guide (No Card Clutter) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '14px',
                paddingTop: '18px',
                borderTop: '1px solid #E2E8F0',
              }}
            >
              {[
                { num: '01', title: 'Isi Data Ringkas', desc: 'Nama, jurusan, sekolah asal & kontak WA.' },
                { num: '02', title: 'Terima Berkas PDF', desc: 'Bukti QR & rincian biaya otomatis tersimpan.' },
                { num: '03', title: 'Daftar Ulang', desc: 'Bawa bukti ke sekolah; data resmi dibantu Panitia.' },
              ].map((step) => (
                <div key={step.num}>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      color: '#1D4ED8',
                      fontVariantNumeric: 'tabular-nums',
                      marginBottom: '4px',
                    }}
                  >
                    {step.num}
                  </div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0F172A', marginBottom: '3px' }}>
                    {step.title}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748B', lineHeight: 1.45 }}>
                    {step.desc}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <img
              src={ppdbFormIllustration}
              alt="Ilustrasi siswa mengisi formulir pendaftaran online"
              style={{
                width: '100%',
                maxWidth: '400px',
                borderRadius: '14px',
                objectFit: 'contain',
              }}
            />
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div style={{ maxWidth: '840px', margin: 'clamp(1.75rem, 3.5vw, 2.75rem) auto 0', padding: '0 1rem' }}>
        {loadingConfig ? (
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '16px',
              padding: '3rem 1.5rem',
              textAlign: 'center',
              color: '#64748B',
              fontSize: '0.94rem',
            }}
          >
            Memuat formulir dan rincian biaya pendaftaran...
          </div>
        ) : config && config.ppdbOpen === false ? (
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '16px',
              padding: 'clamp(2rem, 4vw, 3rem)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#B45309', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '8px' }}>
              Pendaftaran Ditutup Sementara
            </div>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.45rem', fontWeight: 800, color: '#0F254A' }}>
              Formulir PPDB Online Sedang Tidak Dibuka
            </h2>
            <p style={{ margin: '0 auto 24px', maxWidth: '520px', fontSize: '0.95rem', color: '#475569', lineHeight: 1.65 }}>
              {config.ppdbClosedMessage || 'Pendaftaran PPDB online sedang ditutup sementara. Silakan hubungi Panitia PPDB sekolah untuk informasi gelombang berikutnya.'}
            </p>
            {committeeWaUrl && (
              <a
                href={committeeWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  minHeight: '48px',
                  padding: '0 24px',
                  borderRadius: '10px',
                  background: '#1D4ED8',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  textDecoration: 'none',
                }}
              >
                <ShareNoteIcon />
                Hubungi Panitia via WhatsApp
              </a>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '16px',
              padding: 'clamp(1.5rem, 4vw, 2.5rem)',
            }}
          >
            {/* Error Banner */}
            {errorMsg && (
              <div
                role="alert"
                style={{
                  marginBottom: '24px',
                  padding: '14px 16px',
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderLeft: '4px solid #DC2626',
                  borderRadius: '10px',
                  color: '#991B1B',
                  fontSize: '0.9rem',
                  lineHeight: 1.55,
                }}
              >
                {errorMsg}
              </div>
            )}

            {/* Hidden Honeypot Anti-Bot Field */}
            <div style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }} aria-hidden="true">
              <label htmlFor="ppdb-website">Website</label>
              <input
                id="ppdb-website"
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={form.website}
                onChange={(e) => updateField('website', e.target.value)}
              />
            </div>

            {/* ── BAGIAN 1: PILIH JURUSAN & JALUR ── */}
            <div style={{ marginBottom: '32px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1D4ED8', fontVariantNumeric: 'tabular-nums' }}>01</span>
                <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#0F254A' }}>
                  Pilih Program Keahlian & Jalur
                </h2>
              </div>
              <p style={{ margin: '0 0 16px', fontSize: '0.86rem', color: '#64748B' }}>
                Klik salah satu jurusan di bawah ini. Rincian biaya akan menyesuaikan jurusan pilihanmu.
              </p>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '12px',
                  marginBottom: '20px',
                }}
              >
                {majorsList.map((major) => {
                  const selected = form.majorChoice === major.code;
                  return (
                    <button
                      key={major.code}
                      type="button"
                      onClick={() => updateField('majorChoice', major.code)}
                      aria-pressed={selected}
                      style={{
                        textAlign: 'left',
                        padding: '16px',
                        borderRadius: '12px',
                        border: selected ? '2px solid #1D4ED8' : '1px solid #CBD5E1',
                        background: selected ? '#EFF6FF' : '#FFFFFF',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '10px',
                        transition: 'border-color 150ms ease, background-color 150ms ease',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <span
                            style={{
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              color: selected ? '#1D4ED8' : '#475569',
                              letterSpacing: '0.05em',
                            }}
                          >
                            {major.code}
                          </span>
                          {selected && (
                            <span
                              style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '999px',
                                background: '#1D4ED8',
                                color: '#FFFFFF',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <CheckIcon />
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#0F172A', lineHeight: 1.3 }}>
                          {major.name}
                        </div>
                        {major.description && (
                          <div style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '4px', lineHeight: 1.45 }}>
                            {major.description}
                          </div>
                        )}
                      </div>
                      <div
                        style={{
                          paddingTop: '8px',
                          borderTop: selected ? '1px solid #BFDBFE' : '1px solid #F1F5F9',
                          fontSize: '0.8rem',
                          color: '#475569',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <span>Estimasi biaya</span>
                        <strong style={{ color: '#0F254A', fontVariantNumeric: 'tabular-nums' }}>
                          {formatRupiah(major.totalAmount)}
                        </strong>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Track Selection */}
              <div>
                <label style={labelBaseStyle}>Jalur Pendaftaran</label>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '10px',
                  }}
                >
                  {TRACK_OPTIONS.map((t) => {
                    const active = form.track === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => updateField('track', t.value)}
                        aria-pressed={active}
                        style={{
                          textAlign: 'left',
                          padding: '12px 14px',
                          borderRadius: '10px',
                          border: active ? '1.5px solid #1D4ED8' : '1px solid #CBD5E1',
                          background: active ? '#EFF6FF' : '#FFFFFF',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: active ? '#1D4ED8' : '#0F172A' }}>
                          {t.label}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#64748B', marginTop: '2px', lineHeight: 1.4 }}>
                          {t.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <hr style={{ border: 0, borderTop: '1px solid #E2E8F0', margin: '0 0 28px' }} />

            {/* ── BAGIAN 2: DATA DIRI CALON SISWA ── */}
            <div style={{ marginBottom: '32px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1D4ED8', fontVariantNumeric: 'tabular-nums' }}>02</span>
                <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#0F254A' }}>
                  Data Diri Calon Siswa
                </h2>
              </div>
              <p style={{ margin: '0 0 18px', fontSize: '0.86rem', color: '#64748B' }}>
                Tidak perlu memasukkan NIK atau NISN di sini. Data administrasi resmi akan dilengkapi bersama Panitia saat daftar ulang.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ppdb-name" style={labelBaseStyle}>Nama Lengkap *</label>
                  <input
                    id="ppdb-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="Contoh: Ahmad Fauzi Pratama"
                    style={inputBaseStyle}
                  />
                </div>

                <div>
                  <label style={labelBaseStyle}>Jenis Kelamin *</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    {[
                      { val: 'L', label: 'Laki-laki' },
                      { val: 'P', label: 'Perempuan' },
                    ].map((opt) => {
                      const active = form.gender === opt.val;
                      return (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => updateField('gender', opt.val)}
                          aria-pressed={active}
                          style={{
                            minHeight: '48px',
                            borderRadius: '10px',
                            border: active ? '1.5px solid #1D4ED8' : '1px solid #CBD5E1',
                            background: active ? '#EFF6FF' : '#FFFFFF',
                            color: active ? '#1D4ED8' : '#334155',
                            fontWeight: 700,
                            fontSize: '0.92rem',
                            cursor: 'pointer',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label htmlFor="ppdb-school" style={labelBaseStyle}>Asal Sekolah (SMP / MTs) *</label>
                  <input
                    id="ppdb-school"
                    type="text"
                    required
                    value={form.schoolOrigin}
                    onChange={(e) => updateField('schoolOrigin', e.target.value)}
                    placeholder="Contoh: SMP Negeri 1 Bangsri"
                    style={inputBaseStyle}
                  />
                </div>
              </div>
            </div>

            <hr style={{ border: 0, borderTop: '1px solid #E2E8F0', margin: '0 0 28px' }} />

            {/* ── BAGIAN 3: KONTAK & ALAMAT ── */}
            <div style={{ marginBottom: '32px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1D4ED8', fontVariantNumeric: 'tabular-nums' }}>03</span>
                <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#0F254A' }}>
                  Nomor WhatsApp & Alamat Rumah
                </h2>
              </div>
              <p style={{ margin: '0 0 18px', fontSize: '0.86rem', color: '#64748B' }}>
                Pastikan nomor WhatsApp aktif agar Panitia mudah menghubungi jika ada informasi jadwal daftar ulang.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                <div>
                  <label htmlFor="ppdb-phone-student" style={labelBaseStyle}>No. WhatsApp Siswa *</label>
                  <input
                    id="ppdb-phone-student"
                    type="tel"
                    inputMode="tel"
                    required
                    value={form.phoneStudent}
                    onChange={(e) => updateField('phoneStudent', e.target.value)}
                    placeholder="Contoh: 081234567890"
                    style={inputBaseStyle}
                  />
                </div>

                <div>
                  <label htmlFor="ppdb-phone-parent" style={labelBaseStyle}>No. WhatsApp Orang Tua / Wali *</label>
                  <input
                    id="ppdb-phone-parent"
                    type="tel"
                    inputMode="tel"
                    required
                    value={form.phoneParent}
                    onChange={(e) => updateField('phoneParent', e.target.value)}
                    placeholder="Contoh: 085234567890"
                    style={inputBaseStyle}
                  />
                </div>

                <div style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ppdb-address" style={labelBaseStyle}>Alamat Rumah Singkat *</label>
                  <textarea
                    id="ppdb-address"
                    rows={3}
                    required
                    value={form.address}
                    onChange={(e) => updateField('address', e.target.value)}
                    placeholder="Contoh: Desa Bangsri RT 02 / RW 04, Kec. Bangsri, Kab. Jepara"
                    style={{ ...inputBaseStyle, minHeight: '88px', resize: 'vertical' }}
                  />
                </div>
              </div>
            </div>

            <hr style={{ border: 0, borderTop: '1px solid #E2E8F0', margin: '0 0 28px' }} />

            {/* ── BAGIAN 4: TRANSPARANSI RINCIAN BIAYA & VERIFIKASI ── */}
            <div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1D4ED8', fontVariantNumeric: 'tabular-nums' }}>04</span>
                <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#0F254A' }}>
                  Estimasi Rincian Biaya — {selectedMajor?.code}
                </h2>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: '0.86rem', color: '#64748B' }}>
                Rincian ini otomatis tercetak pada berkas PDF penerimaanmu setelah formulir dikirim.
              </p>

              {selectedMajor && (
                <div
                  style={{
                    border: '1px solid #E2E8F0',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    marginBottom: '24px',
                  }}
                >
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                    <thead>
                      <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left' }}>
                        <th style={{ padding: '10px 14px', color: '#475569', fontWeight: 700 }}>Komponen</th>
                        <th style={{ padding: '10px 14px', color: '#475569', fontWeight: 700, textAlign: 'right' }}>Nominal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedMajor.items.map((item, idx) => (
                        <tr key={item.id || idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                          <td style={{ padding: '10px 14px', color: '#0F172A' }}>
                            <div style={{ fontWeight: 600 }}>{item.label}</div>
                            {item.note && <div style={{ fontSize: '0.76rem', color: '#64748B' }}>{item.note}</div>}
                          </td>
                          <td
                            style={{
                              padding: '10px 14px',
                              textAlign: 'right',
                              fontWeight: 600,
                              color: '#0F172A',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {formatRupiah(item.amount)}
                          </td>
                        </tr>
                      ))}
                      <tr style={{ background: '#EFF6FF', borderTop: '1px solid #BFDBFE' }}>
                        <td style={{ padding: '12px 14px', fontWeight: 800, color: '#0F254A' }}>
                          Total Estimasi Pembiayaan
                        </td>
                        <td
                          style={{
                            padding: '12px 14px',
                            textAlign: 'right',
                            fontWeight: 800,
                            color: '#1D4ED8',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatRupiah(selectedMajor.totalAmount)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  {selectedMajor.paymentNote && (
                    <div style={{ padding: '10px 14px', fontSize: '0.8rem', color: '#475569', background: '#F8FAFC', borderTop: '1px solid #E2E8F0' }}>
                      {selectedMajor.paymentNote}
                    </div>
                  )}
                </div>
              )}

              {/* Simple Anti-Bot Math Verification */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: '12px',
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  marginBottom: '22px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                  <label htmlFor="ppdb-challenge" style={{ ...labelBaseStyle, marginBottom: 0 }}>
                    Verifikasi Singkat: <span style={{ color: '#1D4ED8' }}>{config?.challenge?.question || 'Berapa hasil penjumlahan?'}</span> *
                  </label>
                  <button
                    type="button"
                    onClick={loadConfig}
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: '#1D4ED8',
                      cursor: 'pointer',
                      padding: '2px 4px',
                    }}
                  >
                    Ganti soal
                  </button>
                </div>
                <input
                  id="ppdb-challenge"
                  type="text"
                  inputMode="numeric"
                  required
                  value={form.challengeAnswer}
                  onChange={(e) => updateField('challengeAnswer', e.target.value)}
                  placeholder="Tulis angka jawabanmu di sini"
                  style={{ ...inputBaseStyle, maxWidth: '240px' }}
                />
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%',
                  minHeight: '52px',
                  padding: '0 24px',
                  borderRadius: '12px',
                  background: submitting ? '#93C5FD' : '#1D4ED8',
                  color: '#FFFFFF',
                  border: '1px solid #1D4ED8',
                  fontSize: '1rem',
                  fontWeight: 700,
                  cursor: submitting ? 'wait' : 'pointer',
                  transition: 'background-color 150ms ease',
                }}
              >
                {submitting ? 'Menyimpan Data & Menyiapkan Berkas PDF...' : 'Daftar Sekarang & Unduh Berkas'}
              </button>

              <p style={{ margin: '12px 0 0', fontSize: '0.8rem', color: '#64748B', textAlign: 'center', lineHeight: 1.55 }}>
                Pendaftaran tidak dipungut biaya formulir. Butuh bantuan mengisi?{' '}
                {committeeWaUrl ? (
                  <a href={committeeWaUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#1D4ED8', fontWeight: 600 }}>
                    Hubungi Panitia PPDB
                  </a>
                ) : (
                  'Datang langsung ke Sekretariat PPDB Sekolah.'
                )}
              </p>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
