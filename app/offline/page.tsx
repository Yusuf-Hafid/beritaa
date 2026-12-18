import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Anda Sedang Offline',
  description:
    'Halaman fallback KABARLOKA saat perangkat tidak terhubung ke internet.',
  robots: { index: false, follow: false },
};

/**
 * Halaman fallback offline.
 *
 * Sengaja memakai inline style agar tetap tampil utuh walau berkas CSS/JS
 * halaman belum sempat tersimpan di cache service worker.
 */
export default function OfflinePage() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background:
          'radial-gradient(120% 90% at 50% 0%, #13203a 0%, #0b0e14 55%, #07090d 100%)',
        color: '#f4f6fa',
        fontFamily:
          'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
        colorScheme: 'dark',
      }}
    >
      <style>{`
        .kl-offline-actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
        .kl-offline-btn { transition: transform .15s ease, background-color .15s ease, border-color .15s ease; }
        .kl-offline-btn:hover { transform: translateY(-1px); }
        .kl-offline-btn:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
      `}</style>

      <section
        style={{
          width: '100%',
          maxWidth: '440px',
          padding: '36px 28px',
          borderRadius: '20px',
          border: '1px solid rgba(148, 163, 184, 0.18)',
          background: 'rgba(17, 22, 32, 0.82)',
          boxShadow: '0 24px 60px -24px rgba(0, 0, 0, 0.75)',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '64px',
            height: '64px',
            marginBottom: '20px',
            borderRadius: '16px',
            background: 'linear-gradient(135deg, #2878e8 0%, #1046a8 100%)',
            boxShadow: '0 12px 30px -10px rgba(40, 120, 232, 0.7)',
          }}
          aria-hidden
        >
          <svg
            viewBox="0 0 64 64"
            width="34"
            height="34"
            fill="#ffffff"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path d="M17 15h7v14.2L37.2 15h9.1L31.8 30.1 47 49H37.8L24 32.1V49h-7V15Z" />
          </svg>
        </div>

        <p
          style={{
            margin: '0 0 6px',
            fontSize: '11px',
            fontWeight: 800,
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            color: '#60a5fa',
          }}
        >
          KABARLOKA
        </p>

        <h1
          style={{
            margin: '0 0 12px',
            fontSize: '26px',
            lineHeight: 1.2,
            fontWeight: 800,
            letterSpacing: '-0.02em',
          }}
        >
          Anda sedang offline
        </h1>

        <p
          style={{
            margin: '0 0 24px',
            fontSize: '14px',
            lineHeight: 1.65,
            color: '#9aa4b5',
          }}
        >
          Koneksi internet terputus. Halaman berita yang pernah Anda buka tetap
          dapat dibaca dari simpanan offline. Coba sambungkan kembali untuk
          memuat berita terbaru.
        </p>

        <div className="kl-offline-actions">
          {/* Anchor biasa (bukan Link) agar memicu muat ulang penuh saat online. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/"
            className="kl-offline-btn"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 22px',
              borderRadius: '999px',
              background: '#2878e8',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Coba lagi
          </a>
        </div>

        <p
          style={{
            margin: '22px 0 0',
            fontSize: '11px',
            letterSpacing: '0.06em',
            color: '#64748b',
          }}
        >
          Tajam Mengawal Fakta
        </p>
      </section>
    </main>
  );
}
