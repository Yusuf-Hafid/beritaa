/**
 * Aturan tunggal kelayakan rute artikel.
 *
 * Slug adalah satu-satunya segmen URL `/artikel/<slug>`. Slug yang mengandung
 * spasi, garis miring, `?`, `#`, `%`, atau karakter non-URL lain dapat
 * menghasilkan tautan yang tidak cocok dengan resolver halaman detail (404).
 * Modul ini sengaja tanpa dependensi agar bisa dipakai server maupun klien.
 */
const ARTICLE_SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,159}$/;

export function isValidArticleSlug(
  slug: string | null | undefined,
): slug is string {
  return typeof slug === 'string' && ARTICLE_SLUG_PATTERN.test(slug);
}

/** Href artikel yang aman, atau `null` bila slug tidak valid (jangan dirender). */
export function articleHref(slug: string | null | undefined): string | null {
  return isValidArticleSlug(slug) ? `/artikel/${slug}` : null;
}
