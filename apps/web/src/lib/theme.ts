/**
 * ITAFUTE Web Portal Design Tokens
 * Built on the `unslop` design system (CC BY 4.0 by Damir Sokolovsky / @heydamir).
 * Warm paper neutral ramp, 4px spacing grid, single #5B21B6 ITAFUTE accent,
 * restrained typography (weights 400 / 500 / 600), tabular-nums for all TZS figures.
 */

export const colors = {
  bg: '#F7F4EE',
  surface: '#FFFFFF',
  surfaceMuted: '#EFECE5',
  border: '#E2DDD3',
  borderStrong: '#CBC4B6',
  ink: '#181614',
  inkSecondary: '#57534E',
  inkMuted: '#78716C',
  accent: '#5B21B6',
  accentHover: '#4C1D95',
  accentSoft: '#F3EEFC',
  success: '#166534',
  successSoft: '#EAF5EE',
  warning: '#92400E',
  warningSoft: '#FDF3E3',
  danger: '#991B1B',
  dangerSoft: '#FCEAEA',
} as const;

export const DAR_DISTRICTS = ['Ilala', 'Kinondoni', 'Ubungo', 'Temeke', 'Kigamboni'] as const;

export const CATEGORIES = [
  { id: 'electronics', label: 'Electronics' },
  { id: 'bags', label: 'Bags & Accessories' },
  { id: 'shoes', label: 'Shoes & Sneakers' },
  { id: 'fashion', label: 'Fashion & Clothing' },
  { id: 'general', label: 'General Retail' },
] as const;

export function formatTzs(amount?: number): string {
  if (!amount || amount <= 0) return 'TZS 0';
  return `TZS ${Math.round(amount).toLocaleString('en-US')}`;
}
