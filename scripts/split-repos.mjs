import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const EXPORTS_DIR = path.join(ROOT, 'exports');

const WEB_PROFIL_DIR = path.join(EXPORTS_DIR, 'smk-mu4ra-web-profil');
const WEB_PROFIL_ZIP = path.join(EXPORTS_DIR, 'smk-mu4ra-web-profil.zip');
const SIA_DIR = path.join(EXPORTS_DIR, 'smk-mu4ra-sia');

function resetDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyFileRel(srcRel, destRoot, destRel = srcRel) {
  const src = path.join(ROOT, srcRel);
  const dest = path.join(destRoot, destRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing source file: ${srcRel}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyDirRel(srcRel, destRoot, { exclude = [] } = {}) {
  const srcDir = path.join(ROOT, srcRel);
  const destDir = path.join(destRoot, srcRel);
  if (!fs.existsSync(srcDir)) return;

  const isExcluded = (relPath) =>
    exclude.some((pattern) => relPath === pattern || relPath.startsWith(`${pattern}/`));

  function walk(currSrc, currRel) {
    const entries = fs.readdirSync(currSrc, { withFileTypes: true });
    for (const entry of entries) {
      const rel = currRel ? `${currRel}/${entry.name}` : entry.name;
      if (isExcluded(rel)) continue;
      const fullSrc = path.join(currSrc, entry.name);
      const fullDest = path.join(destRoot, rel);
      if (entry.isDirectory()) {
        fs.mkdirSync(fullDest, { recursive: true });
        walk(fullSrc, rel);
      } else {
        fs.mkdirSync(path.dirname(fullDest), { recursive: true });
        fs.copyFileSync(fullSrc, fullDest);
      }
    }
  }

  walk(srcDir, srcRel);
}

function writeFileRel(destRoot, destRel, content) {
  const target = path.join(destRoot, destRel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
}

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8'));
}

function buildWebProfilRepo() {
  resetDir(WEB_PROFIL_DIR);
  const rootPkg = readJson('package.json');

  // 1. Copy public/assets, src/assets, and targeted Portal/Public source files
  copyDirRel('public', WEB_PROFIL_DIR);
  copyDirRel('src/assets', WEB_PROFIL_DIR);

  const webProfilFiles = [
    '.gitignore',
    'server.js',
    'src/index.css',
    'src/main.jsx',
    'src/config/constants.js',
    'src/context/AuthContext.jsx',
    'src/hooks/useAuth.js',
    'src/hooks/useLocalStorage.js',
    'src/services/api.js',
    'src/services/attendanceCache.js',
    'src/services/authToken.js',
    'src/services/mockData.js',
    'src/utils/helpers.js',
    'src/utils/imageCompress.js',
    'src/utils/ppdbPacketPdf.js',
    'src/utils/sessionRouting.js',
    'src/utils/validators.js',
    'src/components/layout/Footer.jsx',
    'src/components/layout/Navbar.jsx',
    'src/components/layout/PublicLayout.jsx',
    'src/components/portal/PortalEditorialQueuePanel.jsx',
    'src/components/public/ProgramKeahlianSection.jsx',
    'src/components/public/PublicHeroStage.jsx',
    'src/components/public/SchoolLocationMap.jsx',
    'src/components/dashboard/PpdbFeeSettingsPanel.jsx',
    'src/components/shared/ErrorBoundary.jsx',
    'src/components/shared/LoadingSpinner.jsx',
    'src/components/shared/OfflineIndicator.jsx',
    'src/components/shared/PpdbDocumentSheet.jsx',
    'src/components/shared/ScrollReveal.jsx',
    'src/components/shared/SmkLogoEmblem.jsx',
    'src/components/ui/Badge.jsx',
    'src/components/ui/Button.jsx',
    'src/components/ui/Card.jsx',
    'src/components/ui/Input.jsx',
    'src/components/ui/LoadingSpinner.jsx',
    'src/components/ui/Modal.jsx',
    'src/components/ui/Table.jsx',
    'src/components/ui/Toast.jsx',
    'src/pages/public/HomePage.jsx',
    'src/pages/public/ProfilPage.jsx',
    'src/pages/public/KejuruanPage.jsx',
    'src/pages/public/BeritaPage.jsx',
    'src/pages/public/BeritaDetailPage.jsx',
    'src/pages/public/PPDBPage.jsx',
    'src/pages/public/PPDBPacketPage.jsx',
    'src/pages/portal/PortalAdminLoginPage.jsx',
    'src/pages/portal/PortalControlUnitPage.jsx',
    'src/pages/dashboard/ManajemenPPDBPage.jsx',
    'server/authUtils.js',
    'server/modules/auditService.js',
    'server/modules/bridgeService.js',
    'server/modules/editorialService.js',
    'server/modules/ppdbService.js',
    'server/modules/portalBackend.js',
  ];

  for (const rel of webProfilFiles) {
    copyFileRel(rel, WEB_PROFIL_DIR);
  }

  // Copy isolated 5-table schema as schema.prisma
  copyFileRel('backend/prisma/schema.web-profil.prisma', WEB_PROFIL_DIR, 'backend/prisma/schema.prisma');

  // Dedicated appLinks.js for Web Profil (never SIA standalone; fallback goes straight to '/')
  writeFileRel(
    WEB_PROFIL_DIR,
    'src/config/appLinks.js',
    `export function isStandaloneSiaMode() {
  return false;
}

export function sanitizeExternalPortalUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return \`\${parsed.origin}\${parsed.pathname.replace(/\\/+$/, '')}\`;
  } catch {
    return '';
  }
}

export function getPublicPortalHref(fallbackPath = '/') {
  const externalUrl = sanitizeExternalPortalUrl(import.meta.env?.VITE_PUBLIC_PORTAL_URL);
  if (externalUrl) {
    return { isExternal: true, href: externalUrl, hasLink: true };
  }
  return {
    isExternal: false,
    href: fallbackPath === '/?view=public' ? '/' : fallbackPath,
    hasLink: true,
  };
}
`
  );

  // Remove stale SIA workspace link from PortalAdminLoginPage.jsx inside Web Profil repo
  const portalLoginPath = path.join(WEB_PROFIL_DIR, 'src/pages/portal/PortalAdminLoginPage.jsx');
  const portalLoginSrc = fs.readFileSync(portalLoginPath, 'utf8')
    .replace('to="/app/home"', 'to="/"')
    .replace('Kembali ke Ruang Kerja SIA', 'Kembali ke Beranda Web Profil');
  fs.writeFileSync(portalLoginPath, portalLoginSrc, 'utf8');

  // Dedicated package.json (slimmed dependencies: no leaflet/recharts)
  const webProfilDeps = { ...rootPkg.dependencies };
  delete webProfilDeps.leaflet;
  delete webProfilDeps['react-leaflet'];
  delete webProfilDeps.recharts;

  writeFileRel(
    WEB_PROFIL_DIR,
    'package.json',
    JSON.stringify(
      {
        name: 'smk-mu4ra-web-profil',
        private: true,
        version: '1.0.0',
        description: 'Website Profil Resmi, SPMB/PPDB, dan Portal Control Unit SMK Muhammadiyah 04 Bangsri',
        type: 'module',
        scripts: {
          dev: 'node server.js',
          start: 'NODE_ENV=production node server.js',
          postinstall: 'prisma generate --schema=backend/prisma/schema.prisma',
          build: 'prisma generate --schema=backend/prisma/schema.prisma && vite build',
          preview: 'vite preview',
          seed: 'node backend/seed.js',
        },
        prisma: {
          schema: 'backend/prisma/schema.prisma',
        },
        dependencies: webProfilDeps,
        devDependencies: rootPkg.devDependencies,
      },
      null,
      2
    ) + '\n'
  );

  // Dedicated slim API entrypoint using portalBackend.js
  writeFileRel(
    WEB_PROFIL_DIR,
    'api/[...path].js',
    `import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { createPortalApiApp } from '../server/modules/portalBackend.js';

dotenv.config();

let prisma = null;
if (process.env.DATABASE_URL) {
  try {
    if (!globalThis.__portalPrisma) {
      globalThis.__portalPrisma = new PrismaClient();
    }
    prisma = globalThis.__portalPrisma;
  } catch (err) {
    console.warn('[Web Profil] PrismaClient unavailable — using in-memory store:', err.message);
    prisma = null;
  }
} else {
  console.warn('[Web Profil] DATABASE_URL not set — using in-memory store');
}

const app = createPortalApiApp({ prisma });
export default app;
`
  );

  // Dedicated Portal DB seed (safe idempotent upsert + scrypt hashing)
  writeFileRel(
    WEB_PROFIL_DIR,
    'backend/seed.js',
    `import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../server/authUtils.js';

dotenv.config();
const prisma = new PrismaClient();

async function main() {
  const adminUsers = [
    {
      username: 'admin',
      password: hashPassword(process.env.SEED_PORTAL_ADMIN_PASSWORD || 'admin123'),
      name: 'Admin Web Profil',
      role: 'admin',
      roles: [],
      isActive: true,
    },
    {
      username: 'staff1',
      password: hashPassword(process.env.SEED_PORTAL_STAFF_PASSWORD || 'staff123'),
      name: 'Staff Humas & SPMB',
      role: 'staff',
      roles: [],
      isActive: true,
    },
  ];

  for (const user of adminUsers) {
    await prisma.user.upsert({
      where: { username: user.username },
      update: {},
      create: user,
    });
  }

  console.log('Seed Web Profil selesai (akun admin & staff1 siap digunakan).');
}

main()
  .catch((err) => {
    console.error('Seed Web Profil error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
`
  );

  // Dedicated Web Profil App.jsx (Zero SIA routes)
  writeFileRel(
    WEB_PROFIL_DIR,
    'src/App.jsx',
    `/* ============================================================
   App.jsx — Standalone Website Profil, SPMB & Portal Control Unit
   Terpisah sepenuhnya dari repo & database SIA Akademik.
   ============================================================ */

import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import LoadingSpinner from './components/shared/LoadingSpinner';
import ErrorBoundary from './components/shared/ErrorBoundary';
import PublicLayout from './components/layout/PublicLayout';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
    },
  },
});

const HomePage = lazy(() => import('./pages/public/HomePage'));
const ProfilPage = lazy(() => import('./pages/public/ProfilPage'));
const KejuruanPage = lazy(() => import('./pages/public/KejuruanPage'));
const BeritaPage = lazy(() => import('./pages/public/BeritaPage'));
const BeritaDetailPage = lazy(() => import('./pages/public/BeritaDetailPage'));
const PPDBPage = lazy(() => import('./pages/public/PPDBPage'));
const PPDBPacketPage = lazy(() => import('./pages/public/PPDBPacketPage'));
const PortalAdminLoginPage = lazy(() => import('./pages/portal/PortalAdminLoginPage'));
const PortalControlUnitPage = lazy(() => import('./pages/portal/PortalControlUnitPage'));

function PortalAdminRoute({ children }) {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0B162C' }}>
        <LoadingSpinner message="Memverifikasi akses Portal Control Unit..." />
      </div>
    );
  }
  if (!isAuthenticated || !user || !['admin', 'staff'].includes(user.role)) {
    return <Navigate to="/portal-admin/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<LoadingSpinner />}>
              <Routes>
                <Route element={<PublicLayout />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/profil" element={<ProfilPage />} />
                  <Route path="/kejuruan" element={<KejuruanPage />} />
                  <Route path="/berita" element={<BeritaPage />} />
                  <Route path="/berita/:id" element={<BeritaDetailPage />} />
                  <Route path="/ppdb" element={<PPDBPage />} />
                  <Route path="/ppdb/berkas" element={<PPDBPacketPage />} />
                </Route>

                <Route path="/portal-admin/login" element={<PortalAdminLoginPage />} />
                <Route
                  path="/portal-admin"
                  element={
                    <PortalAdminRoute>
                      <PortalControlUnitPage />
                    </PortalAdminRoute>
                  }
                />
                <Route path="/portal-admin/*" element={<Navigate to="/portal-admin" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
`
  );

  // Dedicated vite.config.js
  writeFileRel(
    WEB_PROFIL_DIR,
    'vite.config.js',
    `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('xlsx')) return 'vendor-xlsx';
          if (id.includes('@tanstack/react-query')) return 'vendor-query';
          if (id.includes('react-router')) return 'vendor-router';
        },
      },
    },
  },
});
`
  );

  // Dedicated index.html & manifest.json
  writeFileRel(
    WEB_PROFIL_DIR,
    'index.html',
    `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>SMK Muhammadiyah 04 Bangsri — Website Resmi &amp; SPMB</title>
  <meta name="description" content="Website resmi SMK Muhammadiyah 04 Bangsri. Informasi profil sekolah, program keahlian, berita kegiatan, dan pendaftaran siswa baru (SPMB/PPDB)." />
  <meta property="og:title" content="SMK Muhammadiyah 04 Bangsri" />
  <meta property="og:description" content="Website resmi profil sekolah, program keahlian, dan SPMB/PPDB SMK Muhammadiyah 04 Bangsri." />
  <meta property="og:type" content="website" />
  <meta name="theme-color" content="#0F254A" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/main.jsx"></script>
</body>
</html>
`
  );

  writeFileRel(
    WEB_PROFIL_DIR,
    'public/manifest.json',
    JSON.stringify(
      {
        id: '/',
        name: 'SMK Muhammadiyah 04 Bangsri',
        short_name: 'SMK MU4RA',
        description: 'Website Resmi & Portal SPMB SMK Muhammadiyah 04 Bangsri',
        start_url: '/',
        scope: '/',
        display: 'browser',
        theme_color: '#0F254A',
        background_color: '#FFFFFF',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      },
      null,
      2
    ) + '\n'
  );

  copyFileRel('vercel.json', WEB_PROFIL_DIR);

  writeFileRel(
    WEB_PROFIL_DIR,
    '.env.example',
    `# PostgreSQL / Supabase / Neon Database Khusus Web Profil (5 tabel saja)
DATABASE_URL=
DIRECT_URL=

# Kunci rahasia JWT sesi admin portal (minimal 32 karakter acak)
JWT_SECRET=

# Kunci rahasia API Bridge (wajib sama dengan PORTAL_SYNC_SECRET di Repo SIA)
PORTAL_SYNC_SECRET=

# Token untuk Vercel Cron (/api/keep-alive/ping)
CRON_SECRET=

# Google Maps JavaScript API Key untuk peta lokasi sekolah
VITE_GOOGLE_MAPS_API_KEY=
`
  );

  writeFileRel(
    WEB_PROFIL_DIR,
    'README.md',
    `# SMK Muhammadiyah 04 Bangsri — Website Profil & SPMB (Repo 1)

Proyek mandiri khusus **Website Profil Publik**, **SPMB / PPDB**, **Berita Kegiatan**, dan **Portal Control Unit** (\`/portal-admin/login\`).
Terpisah sepenuhnya dari database dan aplikasi SIA Akademik.

## Setup Cepat
1. Salin \`.env.example\` menjadi \`.env\` (atau isi di **Vercel Environment Variables**).
2. Jalankan:
   \`\`\`bash
   npm install
   npx prisma db push --schema=backend/prisma/schema.prisma
   npm run seed
   \`\`\`
3. Set \`PORTAL_SYNC_SECRET\` minimal 16 karakter acak yang **sama persis** dengan yang dipasang di Repo SIA agar API Bridge (\`/api/bridge/*\`) aktif.
`
  );
}

function buildSiaRepo() {
  resetDir(SIA_DIR);
  const rootPkg = readJson('package.json');

  // Copy core SIA files & assets (exclude Web Profil public pages & portal admin)
  const rootFiles = ['.gitignore', 'server.js', 'vite.config.js', 'vercel.json', 'src/index.css', 'src/main.jsx'];
  for (const f of rootFiles) copyFileRel(f, SIA_DIR);

  copyDirRel('api', SIA_DIR);
  copyDirRel('public', SIA_DIR);
  copyDirRel('src/assets', SIA_DIR);
  copyDirRel('src/config', SIA_DIR);
  copyDirRel('src/context', SIA_DIR);
  copyDirRel('src/hooks', SIA_DIR);
  copyDirRel('src/services', SIA_DIR);
  copyDirRel('src/utils', SIA_DIR);
  copyDirRel('server', SIA_DIR, {
    exclude: ['server/modules/portalBackend.js', 'server/modules/portalBackend.test.js'],
  });
  copyDirRel('backend', SIA_DIR, {
    exclude: ['backend/prisma/schema.web-profil.prisma'],
  });

  copyDirRel('src/components', SIA_DIR, {
    exclude: [
      'src/components/portal',
      'src/components/public',
      'src/components/layout/Navbar.jsx',
      'src/components/layout/Footer.jsx',
      'src/components/layout/PublicLayout.jsx',
    ],
  });

  copyDirRel('src/pages', SIA_DIR, {
    exclude: [
      'src/pages/portal',
      'src/pages/public/HomePage.jsx',
      'src/pages/public/ProfilPage.jsx',
      'src/pages/public/KejuruanPage.jsx',
      'src/pages/public/BeritaPage.jsx',
      'src/pages/public/BeritaDetailPage.jsx',
      'src/pages/public/PPDBPage.jsx',
      'src/pages/public/PPDBPacketPage.jsx',
    ],
  });

  // Dedicated package.json
  writeFileRel(
    SIA_DIR,
    'package.json',
    JSON.stringify(
      {
        ...rootPkg,
        name: 'smk-mu4ra-sia',
        description: 'Sistem Informasi Akademik & PWA Guru/Admin/Wali Murid SMK Muhammadiyah 04 Bangsri',
      },
      null,
      2
    ) + '\n'
  );

  // Dedicated Standalone SIA App.jsx (routes directly to /login or active SIA workspace)
  writeFileRel(
    SIA_DIR,
    'src/App.jsx',
    `/* ============================================================
   App.jsx — Standalone Sistem Informasi Akademik (SIA & PWA)
   Terpisah sepenuhnya dari Website Profil Sekolah.
   ============================================================ */

import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { getResumePathForUser, saveLastRoute } from './utils/sessionRouting';

import LoadingSpinner from './components/shared/LoadingSpinner';
import ErrorBoundary from './components/shared/ErrorBoundary';
import OfflineIndicator from './components/shared/OfflineIndicator';
import DashboardLayout from './components/layout/DashboardLayout';
import MobileLayout from './components/mobile/MobileLayout';
import ProtectedRoute from './components/shared/ProtectedRoute';
import RoleGuard from './components/shared/RoleGuard';
import LoginPage from './pages/public/LoginPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
    },
  },
});

function safeLazy(importFn) {
  return lazy(async () => {
    try {
      return await importFn();
    } catch (error) {
      const reloadKey = 'chunk_reload_' + window.location.pathname;
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, 'true');
        window.location.reload();
        return new Promise(() => {});
      }
      sessionStorage.removeItem(reloadKey);
      throw error;
    }
  });
}

const DashboardPage = safeLazy(() => import('./pages/dashboard/DashboardPage'));
const AbsenGuruGPSPage = safeLazy(() => import('./pages/dashboard/AbsenGuruGPSPage'));
const DataSiswaPage = safeLazy(() => import('./pages/dashboard/DataSiswaPage'));
const JadwalPage = safeLazy(() => import('./pages/dashboard/JadwalPage'));
const WaliKelasPage = safeLazy(() => import('./pages/dashboard/WaliKelasPage'));
const AbsensiPage = safeLazy(() => import('./pages/dashboard/AbsensiPage'));
const MonitoringMapelPage = safeLazy(() => import('./pages/dashboard/MonitoringMapelPage'));
const AbsenSholatPage = safeLazy(() => import('./pages/dashboard/AbsenSholatPage'));
const PembayaranPage = safeLazy(() => import('./pages/dashboard/PembayaranPage'));
const NilaiPage = safeLazy(() => import('./pages/dashboard/NilaiPage'));
const PengaturanPage = safeLazy(() => import('./pages/dashboard/PengaturanPage'));
const ManajemenGuruPage = safeLazy(() => import('./pages/dashboard/ManajemenGuruPage'));
const TahunAjarPage = safeLazy(() => import('./pages/dashboard/TahunAjarPage'));
const MataPelajaranPage = safeLazy(() => import('./pages/dashboard/MataPelajaranPage'));
const PoinSikapPage = safeLazy(() => import('./pages/dashboard/PoinSikapPage'));
const AbsensiGuruPage = safeLazy(() => import('./pages/dashboard/AbsensiGuruPage'));
const GuruAbsenPiketPage = safeLazy(() => import('./pages/dashboard/GuruAbsenPiketPage'));
const GuruAbsenMapelPage = safeLazy(() => import('./pages/dashboard/GuruAbsenMapelPage'));
const KalenderAkademikPage = safeLazy(() => import('./pages/dashboard/KalenderAkademikPage'));
const ManajemenJadwalPage = safeLazy(() => import('./pages/dashboard/ManajemenJadwalPage'));
const ManajemenAkunPage = safeLazy(() => import('./pages/dashboard/ManajemenAkunPage'));
const ManajemenBeritaPage = safeLazy(() => import('./pages/dashboard/ManajemenBeritaPage'));
const ManajemenPPDBPage = safeLazy(() => import('./pages/dashboard/ManajemenPPDBPage'));

const MobileHomePage = safeLazy(() => import('./pages/mobile/MobileHomePage'));
const MobileAbsenGPSPage = safeLazy(() => import('./pages/mobile/MobileAbsenGPSPage'));
const MobileAbsenMapelPage = safeLazy(() => import('./pages/mobile/MobileAbsenMapelPage'));
const MobileJadwalPage = safeLazy(() => import('./pages/mobile/MobileJadwalPage'));
const MobileNilaiPage = safeLazy(() => import('./pages/mobile/MobileNilaiPage'));
const MobileSikapPage = safeLazy(() => import('./pages/mobile/MobileSikapPage'));
const MobileNotifPage = safeLazy(() => import('./pages/mobile/MobileNotifPage'));
const MobileProfilPage = safeLazy(() => import('./pages/mobile/MobileProfilPage'));
const MobileSettingsPage = safeLazy(() => import('./pages/mobile/MobileSettingsPage'));
const MobileGuardianPage = safeLazy(() => import('./pages/mobile/MobileGuardianPage'));
const MobileAbsenPiketPage = safeLazy(() => import('./pages/mobile/MobileAbsenPiketPage'));
const MobileWaliKelasPage = safeLazy(() => import('./pages/mobile/MobileWaliKelasPage'));
const MobileMonitoringKelasPage = safeLazy(() => import('./pages/mobile/MobileMonitoringKelasPage'));
const MobileBeritaKegiatanPage = safeLazy(() => import('./pages/mobile/MobileBeritaKegiatanPage'));

function LastRouteTracker() {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (!isAuthenticated || !user) return;
    saveLastRoute(location.pathname, user);
  }, [isAuthenticated, user, location.pathname]);
  return null;
}

function RootRedirect() {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) return <LoadingSpinner message="Memeriksa sesi SIA..." />;
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  return <Navigate to={getResumePathForUser(user)} replace />;
}

function RealtimeSyncBridge() {
  useRealtimeSync();
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RealtimeSyncBridge />
          <BrowserRouter>
            <LastRouteTracker />
            <OfflineIndicator />
            <Suspense fallback={<LoadingSpinner />}>
              <Routes>
                <Route path="/" element={<RootRedirect />} />
                <Route path="/login" element={<LoginPage />} />

                <Route
                  element={
                    <ProtectedRoute>
                      <RoleGuard
                        allowedRoles={['guru', 'staff', 'kepsek', 'wali_murid']}
                        fallback={<Navigate to="/dashboard/ringkasan" replace />}
                      >
                        <MobileLayout />
                      </RoleGuard>
                    </ProtectedRoute>
                  }
                >
                  <Route path="/app" element={<RootRedirect />} />
                  <Route path="/app/home" element={<RoleGuard allowedRoles={['admin', 'guru', 'staff', 'kepsek']} fallback={<Navigate to="/app/monitoring-anak" replace />}><MobileHomePage /></RoleGuard>} />
                  <Route path="/app/absen-gps" element={<RoleGuard allowedRoles={['admin', 'guru', 'staff', 'kepsek']} fallback={<Navigate to="/app/monitoring-anak" replace />}><MobileAbsenGPSPage /></RoleGuard>} />
                  <Route path="/app/absen-mapel" element={<RoleGuard requiredCapability="canTeachSubjects"><MobileAbsenMapelPage /></RoleGuard>} />
                  <Route path="/app/absen-piket" element={<RoleGuard requiredCapability="canInputPiket"><MobileAbsenPiketPage /></RoleGuard>} />
                  <Route path="/app/wali-kelas" element={<RoleGuard requiredCapability="canMonitorHomeroom"><MobileWaliKelasPage /></RoleGuard>} />
                  <Route path="/app/monitoring-kelas" element={<RoleGuard requiredCapability="canSuperviseClasses"><MobileMonitoringKelasPage /></RoleGuard>} />
                  <Route path="/app/monitoring-anak" element={<RoleGuard allowedRoles={['wali_murid', 'admin']}><MobileGuardianPage /></RoleGuard>} />
                  <Route path="/app/jadwal" element={<RoleGuard allowedRoles={['admin', 'guru', 'staff', 'kepsek']} fallback={<Navigate to="/app/monitoring-anak" replace />}><MobileJadwalPage /></RoleGuard>} />
                  <Route path="/app/nilai" element={<RoleGuard requiredCapability={['canTeachSubjects', 'canSuperviseClasses']}><MobileNilaiPage /></RoleGuard>} />
                  <Route path="/app/sikap" element={<RoleGuard allowedRoles={['admin', 'guru', 'kepsek']}><MobileSikapPage /></RoleGuard>} />
                  <Route path="/app/berita-kegiatan" element={<RoleGuard allowedRoles={['admin', 'guru', 'staff', 'kepsek']} fallback={<Navigate to="/app/monitoring-anak" replace />}><MobileBeritaKegiatanPage /></RoleGuard>} />
                  <Route path="/app/notif" element={<MobileNotifPage />} />
                  <Route path="/app/profil" element={<MobileProfilPage />} />
                  <Route path="/app/settings" element={<MobileSettingsPage />} />
                </Route>

                <Route
                  element={
                    <ProtectedRoute>
                      <RoleGuard allowedRoles={['admin', 'guru', 'staff', 'kepsek']} fallback={<Navigate to="/app/monitoring-anak" replace />}>
                        <DashboardLayout />
                      </RoleGuard>
                    </ProtectedRoute>
                  }
                >
                  <Route path="/dashboard" element={<RootRedirect />} />
                  <Route path="/dashboard/ringkasan" element={<DashboardPage />} />
                  <Route path="/dashboard/tahun-ajar" element={<TahunAjarPage />} />
                  <Route path="/dashboard/mata-pelajaran" element={<MataPelajaranPage />} />
                  <Route path="/dashboard/manajemen-jadwal" element={<ManajemenJadwalPage />} />
                  <Route path="/dashboard/siswa" element={<DataSiswaPage />} />
                  <Route path="/dashboard/guru" element={<ManajemenGuruPage />} />
                  <Route path="/dashboard/wali-kelas" element={<RoleGuard requiredCapability="canMonitorHomeroom"><WaliKelasPage /></RoleGuard>} />
                  <Route path="/dashboard/jadwal" element={<JadwalPage />} />
                  <Route path="/dashboard/absensi" element={<AbsensiPage />} />
                  <Route path="/dashboard/monitoring-mapel" element={<RoleGuard requiredCapability="canSuperviseClasses"><MonitoringMapelPage /></RoleGuard>} />
                  <Route path="/dashboard/absensi-guru" element={<AbsensiGuruPage />} />
                  <Route path="/dashboard/nilai" element={<NilaiPage />} />
                  <Route path="/dashboard/poin-sikap" element={<PoinSikapPage />} />
                  <Route path="/dashboard/absen-guru" element={<AbsenGuruGPSPage />} />
                  <Route path="/dashboard/guru-absen-piket" element={<RoleGuard requiredCapability="canInputPiket"><GuruAbsenPiketPage /></RoleGuard>} />
                  <Route path="/dashboard/guru-absen-mapel" element={<RoleGuard requiredCapability="canTeachSubjects"><GuruAbsenMapelPage /></RoleGuard>} />
                  <Route path="/dashboard/berita" element={<RoleGuard allowedRoles={['admin', 'staff']}><ManajemenBeritaPage /></RoleGuard>} />
                  <Route path="/dashboard/ppdb" element={<RoleGuard allowedRoles={['admin', 'staff']}><ManajemenPPDBPage /></RoleGuard>} />
                  <Route path="/dashboard/akun" element={<RoleGuard allowedRoles={['admin']}><ManajemenAkunPage /></RoleGuard>} />
                  <Route path="/dashboard/pengaturan" element={<RoleGuard allowedRoles={['admin']}><PengaturanPage /></RoleGuard>} />
                  <Route path="/dashboard/absen-sholat" element={<AbsenSholatPage />} />
                  <Route path="/dashboard/pembayaran" element={<PembayaranPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
`
  );

  copyFileRel('index.html', SIA_DIR);

  writeFileRel(
    SIA_DIR,
    '.env.example',
    `# Database Utama SIA Akademik (PostgreSQL / Supabase / Neon)
DATABASE_URL=
DIRECT_URL=

# Kunci rahasia JWT sesi pengguna SIA (minimal 32 karakter acak)
JWT_SECRET=

# API Bridge ke Website Profil (HTTPS di produksi)
PORTAL_BRIDGE_URL=
PORTAL_SYNC_SECRET=

# Isolasi Tautan: wajib true di SIA agar halaman utama langsung menuju login
VITE_SIA_STANDALONE=true
VITE_PUBLIC_PORTAL_URL=

# Cron & Maps
CRON_SECRET=
VITE_GOOGLE_MAPS_API_KEY=
`
  );

  writeFileRel(
    SIA_DIR,
    'README.md',
    `# SIA SMK Muhammadiyah 04 Bangsri — Aplikasi Akademik Mandiri (Repo 2)

Proyek mandiri khusus **Dashboard Admin SIA**, **Aplikasi PWA Guru & Wali Murid**, serta sinkronisasi API Bridge dengan Website Profil.

## Setup Cepat
1. Salin \`.env.example\` menjadi \`.env\` (atau isi di **Vercel Environment Variables**).
2. Pastikan \`VITE_SIA_STANDALONE=true\` agar pengunjung langsung diarahkan ke layar login.
3. Hubungkan ke Repo 1 (Website Profil) dengan mengisi:
   - \`PORTAL_BRIDGE_URL=https://domain-web-profil.sch.id\`
   - \`PORTAL_SYNC_SECRET=<samakan persis dengan Repo Web Profil>\`
4. Jalankan:
   \`\`\`bash
   npm install
   npx prisma db push --schema=backend/prisma/schema.prisma
   \`\`\`
`
  );
}

function packageWebProfilZip() {
  fs.rmSync(WEB_PROFIL_ZIP, { force: true });
  const pyScript = `
import os, sys, zipfile
src_dir, zip_path = sys.argv[1], sys.argv[2]
skip_dirs = {'node_modules', 'dist', '.git', '.playwright-cli'}
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(src_dir):
        dirs[:] = [d for d in sorted(dirs) if d not in skip_dirs]
        for file in sorted(files):
            full_path = os.path.join(root, file)
            rel_path = os.path.relpath(full_path, os.path.dirname(src_dir))
            zf.write(full_path, rel_path)
`;
  execFileSync('python3', ['-c', pyScript, WEB_PROFIL_DIR, WEB_PROFIL_ZIP], { stdio: 'inherit' });
}

const includeSia = process.argv.includes('--both') || process.argv.includes('--include-sia');

buildWebProfilRepo();
packageWebProfilZip();

if (includeSia) {
  buildSiaRepo();
} else {
  fs.rmSync(SIA_DIR, { recursive: true, force: true });
}

const zipSizeMb = (fs.statSync(WEB_PROFIL_ZIP).size / (1024 * 1024)).toFixed(2);
console.log('Export Web Profil selesai:');
console.log(`- Folder : ${path.relative(ROOT, WEB_PROFIL_DIR)}`);
console.log(`- ZIP    : ${path.relative(ROOT, WEB_PROFIL_ZIP)} (${zipSizeMb} MB)`);
if (includeSia) {
  console.log(`- SIA    : ${path.relative(ROOT, SIA_DIR)}`);
}
