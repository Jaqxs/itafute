import type { LanguageCode } from './types.ts';

export interface CategoryDefinition {
  id: string;
  vertical: 'product' | 'service';
  labelEn: string;
  labelSw: string;
  icon: string;
  imageUrl: string;
  bg: string;
}

export const PRODUCT_CATEGORIES: readonly CategoryDefinition[] = [
  {
    id: 'beauty',
    vertical: 'product',
    labelEn: 'Beauty & Skincare',
    labelSw: 'Urembo',
    icon: 'sparkles-outline',
    imageUrl: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=300&q=80',
    bg: '#F5F3FF',
  },
  {
    id: 'fashion',
    vertical: 'product',
    labelEn: 'Fashion & Vitenge',
    labelSw: 'Mitindo & Vitenge',
    icon: 'shirt-outline',
    imageUrl: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=300&q=80',
    bg: '#FFF7ED',
  },
  {
    id: 'shoes',
    vertical: 'product',
    labelEn: 'Shoes',
    labelSw: 'Viatu',
    icon: 'footsteps-outline',
    imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=300&q=80',
    bg: '#F1F5F9',
  },
  {
    id: 'bags',
    vertical: 'product',
    labelEn: 'Bags',
    labelSw: 'Mikoba',
    icon: 'bag-handle-outline',
    imageUrl: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=300&q=80',
    bg: '#FEF3C7',
  },
  {
    id: 'electronics',
    vertical: 'product',
    labelEn: 'Phones & Tech',
    labelSw: 'Simu & Teknolojia',
    icon: 'laptop-outline',
    imageUrl: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=300&q=80',
    bg: '#EFF6FF',
  },
  {
    id: 'home',
    vertical: 'product',
    labelEn: 'Home & Living',
    labelSw: 'Nyumbani',
    icon: 'home-outline',
    imageUrl: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=300&q=80',
    bg: '#F0FDF4',
  },
  {
    id: 'food',
    vertical: 'product',
    labelEn: 'Food & Spices',
    labelSw: 'Vyakula & Viungo',
    icon: 'restaurant-outline',
    imageUrl: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=300&q=80',
    bg: '#FEF2F2',
  },
  {
    id: 'sports',
    vertical: 'product',
    labelEn: 'Sports & Gym',
    labelSw: 'Michezo',
    icon: 'barbell-outline',
    imageUrl: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=300&q=80',
    bg: '#ECFDF5',
  },
  {
    id: 'baby',
    vertical: 'product',
    labelEn: 'Baby & Kids',
    labelSw: 'Watoto',
    icon: 'happy-outline',
    imageUrl: 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?w=300&q=80',
    bg: '#FDF2F8',
  },
  {
    id: 'general',
    vertical: 'product',
    labelEn: 'Other Products',
    labelSw: 'Bidhaa Nyingine',
    icon: 'cube-outline',
    imageUrl: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=300&q=80',
    bg: '#F8FAFC',
  },
] as const;

export const SERVICE_CATEGORIES: readonly CategoryDefinition[] = [
  {
    id: 'beauty_salon',
    vertical: 'service',
    labelEn: 'Salon & Braiding',
    labelSw: 'Saluni & Kusuka',
    icon: 'cut-outline',
    imageUrl: 'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=300&q=80',
    bg: '#FDF2F8',
  },
  {
    id: 'tailoring',
    vertical: 'service',
    labelEn: 'Tailoring (Fundi)',
    labelSw: 'Ushonaji (Fundi)',
    icon: 'shirt-outline',
    imageUrl: 'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?w=300&q=80',
    bg: '#FFF7ED',
  },
  {
    id: 'events',
    vertical: 'service',
    labelEn: 'Sherehe & Decor',
    labelSw: 'Sherehe & Mapambo',
    icon: 'sparkles-outline',
    imageUrl: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=300&q=80',
    bg: '#FEF3C7',
  },
  {
    id: 'photography',
    vertical: 'service',
    labelEn: 'Photo & Video',
    labelSw: 'Picha & Video',
    icon: 'camera-outline',
    imageUrl: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=300&q=80',
    bg: '#EFF6FF',
  },
  {
    id: 'repairs',
    vertical: 'service',
    labelEn: 'Fundi & Repairs',
    labelSw: 'Ufundi & Matengenezo',
    icon: 'construct-outline',
    imageUrl: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=300&q=80',
    bg: '#F1F5F9',
  },
  {
    id: 'cleaning',
    vertical: 'service',
    labelEn: 'Cleaning & Dobi',
    labelSw: 'Usafi & Dobi',
    icon: 'water-outline',
    imageUrl: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?w=300&q=80',
    bg: '#ECFEFF',
  },
  {
    id: 'catering',
    vertical: 'service',
    labelEn: 'Catering & Pilau',
    labelSw: 'Mapishi & Catering',
    icon: 'restaurant-outline',
    imageUrl: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=300&q=80',
    bg: '#FEF2F2',
  },
  {
    id: 'logistics',
    vertical: 'service',
    labelEn: 'Boda & Moving',
    labelSw: 'Usafirishaji',
    icon: 'car-outline',
    imageUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=300&q=80',
    bg: '#FFFBEB',
  },
  {
    id: 'tutoring',
    vertical: 'service',
    labelEn: 'Tuition & Courses',
    labelSw: 'Masomo & Mafunzo',
    icon: 'school-outline',
    imageUrl: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=300&q=80',
    bg: '#F5F3FF',
  },
  {
    id: 'design_tech',
    vertical: 'service',
    labelEn: 'Design & IT',
    labelSw: 'Ubunifu & IT',
    icon: 'color-palette-outline',
    imageUrl: 'https://images.unsplash.com/photo-1561070791-2526d30994b5?w=300&q=80',
    bg: '#EEF2FF',
  },
] as const;

const ALL_CATEGORIES: readonly CategoryDefinition[] = [
  ...PRODUCT_CATEGORIES,
  ...SERVICE_CATEGORIES,
];

/**
 * Curated Popular Categories for Explore (blending top Tanzania Products + top Services
 * in the exact same 3D icon card design).
 */
const POPULAR_EXPLORE_IDS = [
  'beauty',
  'fashion',
  'beauty_salon',
  'electronics',
  'events',
  'shoes',
  'repairs',
  'tailoring',
  'catering',
  'home',
  'photography',
  'bags',
] as const;

export const POPULAR_EXPLORE_CATEGORIES: readonly CategoryDefinition[] = POPULAR_EXPLORE_IDS
  .map((id) => ALL_CATEGORIES.find((c) => c.id === id))
  .filter((c): c is CategoryDefinition => Boolean(c));

export function getCategoryById(categoryId: string): CategoryDefinition | undefined {
  return ALL_CATEGORIES.find((c) => c.id === categoryId.toLowerCase());
}

export function getCategoryLabel(categoryId: string, lang: LanguageCode = 'en'): string {
  const found = getCategoryById(categoryId);
  if (found) return lang === 'sw' ? found.labelSw : found.labelEn;
  return categoryId ? categoryId.charAt(0).toUpperCase() + categoryId.slice(1).replace(/_/g, ' ') : 'General';
}
