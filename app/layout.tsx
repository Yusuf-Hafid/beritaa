import './globals.css';
import type { Metadata } from 'next';
import Script from 'next/script';
import localFont from 'next/font/local';
import { ThemeProvider } from '@/components/providers/theme-provider';

const fontSerif = localFont({
  src: './fonts/fraunces-latin.woff2',
  variable: '--font-serif',
  display: 'swap',
  weight: '400 900',
  style: 'normal',
});

const fontSans = localFont({
  src: './fonts/plus-jakarta-sans-latin.woff2',
  variable: '--font-sans',
  display: 'swap',
  weight: '400 800',
  style: 'normal',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://kabarloka.vercel.app'),
  title: {
    default: 'KABARLOKA — Portal Berita Terkini Indonesia',
    template: '%s | KABARLOKA',
  },
  description:
    'KABARLOKA adalah portal berita Indonesia dengan liputan terkini, akurat, dan mendalam seputar nasional, ekonomi, olahraga, teknologi, dan hiburan.',
  keywords: ['berita', 'indo', 'kabarloka', 'berita indonesia', 'portal berita', 'berita terkini'],
  applicationName: 'KABARLOKA',
  appleWebApp: {
    capable: true,
    title: 'KABARLOKA',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [{ url: '/kabarloka.svg', type: 'image/svg+xml' }],
    apple: [
      {
        url: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
    ],
  },
  openGraph: {
    title: 'KABARLOKA — Portal Berita Terkini Indonesia',
    description:
      'KABARLOKA adalah portal berita Indonesia dengan liputan terkini, akurat, dan mendalam seputar nasional, ekonomi, olahraga, teknologi, dan hiburan.',
    type: 'website',
    locale: 'id_ID',
    siteName: 'KABARLOKA',
    url: 'https://kabarloka.vercel.app/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'KABARLOKA — Portal Berita Terkini Indonesia',
    description:
      'KABARLOKA adalah portal berita Indonesia dengan liputan terkini, akurat, dan mendalam seputar nasional, ekonomi, olahraga, teknologi, dan hiburan.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${fontSerif.variable} ${fontSans.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans bg-background text-foreground antialiased selection:bg-brand/20 selection:text-foreground">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          enableColorScheme
          disableTransitionOnChange={false}
        >
          {children}
        </ThemeProvider>
        {/* Khusus Android: tangkap event install sebelum hidrasi agar tidak
            hilang saat browser memicu beforeinstallprompt lebih awal. */}
        <Script id="kabarloka-android-install-capture" strategy="beforeInteractive">
          {`(function(){if(!/Android/i.test(navigator.userAgent))return;window.addEventListener('beforeinstallprompt',function(event){event.preventDefault();window.__kabarlokaAndroidInstallPrompt=event;});})();`}
        </Script>
      </body>
    </html>
  );
}
