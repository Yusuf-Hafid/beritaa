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
    'Berlangganan newsletter KABARLOKA: ringkasan berita harian, analisis ekonomi, dan analisis mingguan langsung ke email Anda.',
  alternates: {
    canonical: '/newsletter',
  },
};

/** Jumlah pembaca mengikuti database, jadi halaman dirender saat diminta. */
export const dynamic = 'force-dynamic';

const EDITIONS: NewsletterEditionId[] = [
  'harian',
  'ekonomi',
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

interface NewsletterPageProps {
  searchParams?: Promise<{
    verify?: string | string[];
    unsubscribe?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function NewsletterPage({ searchParams }: NewsletterPageProps) {
  const counts = await getSubscriberCounts();
  const params = searchParams ? await searchParams : {};
  const verifyStatus = firstParam(params.verify);
  const unsubscribeStatus = firstParam(params.unsubscribe);

  const initialNotice = verifyStatus
    ? { type: 'verify' as const, status: verifyStatus.slice(0, 32) }
    : unsubscribeStatus
      ? { type: 'unsubscribe' as const, status: unsubscribeStatus.slice(0, 32) }
      : null;

  return (
    <NewsletterPageClient counts={counts} initialNotice={initialNotice} />
  );
}
