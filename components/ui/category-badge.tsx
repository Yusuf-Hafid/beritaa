'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import { getCategory } from '@/data/categories';
import { CategoryIcon } from '@/components/ui/category-icon';
import { useI18n } from '@/components/providers/language-provider';

interface CategoryBadgeProps {
  slug: string;
  variant?: 'solid' | 'outline' | 'pill';
  className?: string;
  asLink?: boolean;
}

export function CategoryBadge({
  slug,
  variant = 'solid',
  className,
  asLink = true,
}: CategoryBadgeProps) {
  const { t } = useI18n();
  const category = getCategory(slug);
  // Kategori yang tidak terdaftar di data/categories (mis. 'gaya-hidup' dari
  // feed) tetap menampilkan badge agar konsisten, bukan menghilang.
  const label = category ? category.name : slug.replace(/-/g, ' ');
  const color = category ? category.color : 'hsl(210 40% 42%)';

  const baseClass = 'inline-flex items-center gap-1 shrink-0 whitespace-nowrap text-[0.625rem] font-bold uppercase leading-none tracking-[0.16em] transition-all';

  const variantClass =
    variant === 'pill'
      ? 'rounded-full px-2.5 py-1 border'
      : 'rounded-md px-2 py-1';

  const badgeClassName = cn(
    baseClass,
    variantClass,
    asLink && 'hover:opacity-80 active:opacity-70',
    className,
  );

  const style =
    variant === 'outline' || variant === 'pill'
      ? { color, borderColor: `${color}40`, backgroundColor: `${color}10` }
      : { backgroundColor: color, color: '#fff' };

  if (!asLink) {
    return (
      <span className={badgeClassName} style={style}>
        <CategoryIcon slug={slug} className="h-3.5 w-3.5" />
        {t(label)}
      </span>
    );
  }

  return (
    <Link href={`/${slug}`} className={badgeClassName} style={style}>
      <CategoryIcon slug={slug} className="h-3.5 w-3.5" />
      {t(label)}
    </Link>
  );
}
