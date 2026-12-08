'use client'
import TabBar from '@/components/layout/TabBar'
import ToastContainer from '@/components/ui/Toast'
import AlertHost from '@/components/ui/AlertHost'

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Covers status-bar safe area so scrolled content does not show through */}
      <div
        aria-hidden
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: 'env(safe-area-inset-top, 0px)',
          background: 'var(--color-bg)',
          zIndex: 'var(--z-status-mask)' as unknown as number,
          pointerEvents: 'none',
        }}
      />
      <main style={{ minHeight: '100vh' }}>
        {/*
          No pageFadeIn: tab switches should be instant (native tab bar feel).
          Avoid transform on this ancestor — it breaks position:fixed descendants.
        */}
        <div style={{
          width: '100%',
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
        }}>
          {children}
        </div>
        <ToastContainer />
        <AlertHost />
      </main>
      <TabBar />
    </>
  )
}
