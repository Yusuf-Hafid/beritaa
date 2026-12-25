import type { MetadataRoute } from 'next';
import { categories } from '@/data/categories';
import { articleHref } from '@/lib/article-route';
import { getAllArticles } from '@/lib/get-articles';

const BASE = 'https://kabarloka.vercel.app';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${BASE}/`, changeFrequency: 'hourly', priority: 1 },
    { url: `${BASE}/tentang-kami`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/redaksi`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/kontak`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/iklan`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/karier`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/newsletter`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/pedoman-media`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${BASE}/arsip`, changeFrequency: 'daily', priority: 0.6 },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = categories.map((c) => ({
    url: `${BASE}/${c.slug}`,
    changeFrequency: 'hourly',
    priority: 0.8,
  }));

  let articleRoutes: MetadataRoute.Sitemap = [];
  try {
    const articles = await getAllArticles('id');
    articleRoutes = articles.flatMap((a) => {
      const href = articleHref(a.slug);
      if (!href) return [];

      return [
        {
          url: `${BASE}${href}`,
          lastModified: new Date(a.publishedAt),
          changeFrequency: 'weekly' as const,
          priority: 0.7,
        },
      ];
    });
  } catch {
    articleRoutes = [];
  }

  return [...staticRoutes, ...categoryRoutes, ...articleRoutes];
}
