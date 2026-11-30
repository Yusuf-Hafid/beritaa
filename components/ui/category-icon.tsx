import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { categoryIcons } from '@/data/category-icons';

interface CategoryIconProps {
  slug: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Ikon kategori berita. Tidak menambahkan elemen apa pun bila slug
 * tidak dikenal, sehingga aman dipakai di navigasi maupun badge.
 */
export function CategoryIcon({ slug, className, style }: CategoryIconProps) {
  const Icon = categoryIcons[slug];
  if (!Icon) return null;

  return <Icon className={cn('shrink-0', className)} style={style} aria-hidden />;
}
