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
          pageEnter(transform) 금지: transform이 있는 조상은 position:fixed 자손의
          containing block이 되어 FAB/모달이 뷰포트 대신 스크롤 영역에 붙음.
          opacity-only pageFadeIn 사용.
        */}
        <div style={{
          width: '100%',
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          animation: 'pageFadeIn 0.25s ease both',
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
