import './globals.css';
import type { Metadata } from 'next';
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
  metadataBase: new URL('https://berita-indonews.vercel.app'),
  title: {
    default: 'INDONEWS — Portal Berita Terkini Indonesia',
    template: '%s | INDONEWS',
  },
  description:
    'INDONEWS adalah portal berita Indonesia yang menyajikan liputan terkini, akurat, dan mendalam seputar nasional, internasional, ekonomi, olahraga, teknologi, dan hiburan. Sebagai media berita indo yang berkomitmen pada verifikasi dan kecepatan, INDONEWS menghadirkan informasi terpercaya untuk pembaca di seluruh nusantara.',
  keywords: ['berita', 'indo', 'indonews', 'berita indonesia', 'portal berita', 'berita terkini'],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'INDONEWS — Portal Berita Terkini Indonesia',
    description:
      'INDONEWS adalah portal berita Indonesia yang menyajikan liputan terkini, akurat, dan mendalam seputar nasional, internasional, ekonomi, olahraga, teknologi, dan hiburan. Sebagai media berita indo yang berkomitmen pada verifikasi dan kecepatan, INDONEWS menghadirkan informasi terpercaya untuk pembaca di seluruh nusantara.',
    type: 'website',
    locale: 'id_ID',
    siteName: 'INDONEWS',
    url: 'https://berita-indonews.vercel.app/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'INDONEWS — Portal Berita Terkini Indonesia',
    description:
      'INDONEWS adalah portal berita Indonesia yang menyajikan liputan terkini, akurat, dan mendalam seputar nasional, internasional, ekonomi, olahraga, teknologi, dan hiburan. Sebagai media berita indo yang berkomitmen pada verifikasi dan kecepatan, INDONEWS menghadirkan informasi terpercaya untuk pembaca di seluruh nusantara.',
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
      </body>
    </html>
  );
}
