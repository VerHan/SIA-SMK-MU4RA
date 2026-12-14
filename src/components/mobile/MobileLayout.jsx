/* ============================================================
   MobileLayout.jsx — Responsive Web Client Shell (/app/*)
   Mobile touch-first layout (<768px) expanding cleanly to a
   full editorial workspace on tablet/desktop (>=768px).
   ============================================================ */

import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import MobileHeader from './MobileHeader';
import MobileBottomNav from './MobileBottomNav';

export default function MobileLayout() {
  return (
    <div className="sia-client-root">
      <MobileHeader />

      <main className="sia-client-main">
        <Suspense
          fallback={
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '42vh',
                color: '#64748B',
                fontSize: '14px',
              }}
            >
              Memuat halaman...
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      <MobileBottomNav />
    </div>
  );
}
