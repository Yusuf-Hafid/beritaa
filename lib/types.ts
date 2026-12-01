export type CategorySlug =
  | 'nasional'
  | 'internasional'
  | 'ekonomi'
  | 'olahraga'
  | 'teknologi'
  | 'hiburan'
  | 'gaya-hidup'
  | 'hukum';

export interface Category {
  slug: CategorySlug;
  name: string;
  color: string;
  description: string;
}

export interface Author {
  id: string;
  name: string;
  role: string;
  avatarUrl: string;
}

export interface Article {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: ArticleContent[];
  category: CategorySlug;
  author: Author;
  publishedAt: string;
  readTime: number;
  thumbnailUrl: string;
  thumbnailAlt: string;
  tags: string[];
  isBreaking: boolean;
  isFeatured: boolean;
  /** URL artikel asli di penerbit (khusus berita dari GNews). */
  sourceUrl?: string;
  /** Nama penerbit asal berita. */
  sourceName?: string;
  /** Bahasa isi artikel saat ini (ISO 639-1). */
  contentLanguage?: string;
}

export interface ArticleContent {
  type: 'paragraph' | 'heading' | 'quote' | 'image';
  text?: string;
  caption?: string;
  imageUrl?: string;
  imageAlt?: string;
}

export interface SearchIndexItem {
  slug: string;
  title: string;
  category: CategorySlug;
  publishedAt: string;
  thumbnailUrl: string;
}

/** Data ringkas untuk panel mega menu; tanpa isi artikel agar payload klien kecil. */
export interface MegaMenuArticle {
  id: string;
  slug: string;
  title: string;
  thumbnailUrl: string;
  thumbnailAlt: string;
  publishedAt: string;
}

export interface NavItem {
  label: string;
  href: string;
  megaMenu?: {
    title: string;
    description: string;
  };
}

export interface SubTopik {
  label: string;
  href: string;
}
