import type { Metadata } from 'next';
import {
  createAdminClient,
  isSupabaseAdminConfigured,
} from '@/utils/supabase/server';
import {
  NewsletterPageClient,
  type NewsletterEditionId,
  type SubscriberCounts,
} from './newsletter-page-client';

export const metadata: Metadata = {
  title: 'Newsletter',
  description:
    'Berlangganan newsletter KABARLOKA: ringkasan berita harian, analisis ekonomi, dan kurasi teknologi langsung ke email Anda.',
  alternates: {
    canonical: '/newsletter',
  },
};

/** Jumlah pembaca mengikuti database, jadi halaman dirender saat diminta. */
export const dynamic = 'force-dynamic';

const EDITIONS: NewsletterEditionId[] = [
  'harian',
  'ekonomi',
  'teknologi',
  'mingguan',
];

/**
 * Hitung subscriber total dan per edisi. `editions` bertipe text[], sehingga
 * irisan edisi memakai `contains` (Postgres `@>`). Tiap edisi memakai count
 * head agar tidak menarik seluruh baris ke server.
 */
async function getSubscriberCounts(): Promise<SubscriberCounts | null> {
  if (!isSupabaseAdminConfigured()) {
    console.error(
      '[newsletter] Supabase belum dikonfigurasi; jumlah pembaca disembunyikan.'
    );
    return null;
  }

  const supabase = createAdminClient();
  const [total, ...perEdition] = await Promise.all([
    supabase
      .from('newsletter_subscribers')
      .select('id', { count: 'exact', head: true }),
    ...EDITIONS.map((edition) =>
      supabase
        .from('newsletter_subscribers')
        .select('id', { count: 'exact', head: true })
        .contains('editions', [edition])
    ),
  ]);

  const errors = [total, ...perEdition]
    .map((result) => result.error)
    .filter((error): error is NonNullable<typeof error> => Boolean(error));

  if (errors.length > 0) {
    console.error(
      '[newsletter] count gagal:',
      errors.map((error) => error.message).join(' | ')
    );
    return null;
  }

  const editions = Object.fromEntries(
    EDITIONS.map((edition, index) => [edition, perEdition[index].count ?? 0])
  ) as Record<NewsletterEditionId, number>;

  return { total: total.count ?? 0, editions };
}

export default async function NewsletterPage() {
  const counts = await getSubscriberCounts();
  return <NewsletterPageClient counts={counts} />;
}
