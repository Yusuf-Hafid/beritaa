import {
  Clapperboard,
  Cpu,
  Globe,
  Heart,
  Landmark,
  Scale,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from 'lucide-react';

/**
 * Satu sumber pemetaan ikon kategori.
 *
 * Ikon dipilih agar mudah dikenali dan tetap netral — tanpa dekorasi
 * berlebihan — serta dipakai bersama oleh navigasi kategori dan badge
 * kategori pada berita.
 */
export const categoryIcons: Record<string, LucideIcon> = {
  nasional: Landmark,
  internasional: Globe,
  ekonomi: TrendingUp,
  olahraga: Trophy,
  teknologi: Cpu,
  hiburan: Clapperboard,
  'gaya-hidup': Heart,
  hukum: Scale,
};

export function getCategoryIcon(slug: string): LucideIcon | undefined {
  return categoryIcons[slug];
}
