import type { LanguageCode } from '@itafute/shared';

export function formatTzs(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `TZS ${safe.toLocaleString('en-US')}`;
}

export function formatAmountInput(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  const cleaned = digits.replace(/^0+(?=\d)/, '');
  return Number(cleaned).toLocaleString('en-US');
}

export function parseAmountInput(value: string | number | undefined | null): number {
  if (value === undefined || value === null) return 0;
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getTotalPriceTzs(basePriceTzs: number, deliveryFeeTzs = 0): number {
  return Math.max(0, basePriceTzs) + Math.max(0, deliveryFeeTzs);
}

export function buildWhatsAppUrl(whatsappNumber: string, message: string): string {
  const digits = whatsappNumber.replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildInstagramUrl(handle?: string): string | null {
  if (!handle) return null;
  const cleaned = handle.replace(/^@+/, '').trim();
  if (!cleaned) return null;
  return `https://instagram.com/${encodeURIComponent(cleaned)}`;
}

export function buildSellerInquiryMessage(
  lang: LanguageCode,
  productTitle: string,
  priceTzs: number,
): string {
  if (lang === 'sw') {
    return `Habari! Nimeona "${productTitle}" (${formatTzs(priceTzs)}) kwenye ITAFUTE. Je, bado ipo dukani?`;
  }
  return `Hello! I found "${productTitle}" (${formatTzs(priceTzs)}) on ITAFUTE. Is it still in stock?`;
}

export function extractApiBaseFromScriptUrl(raw?: string, port = 4000): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const withoutScheme = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const host = withoutScheme.split(/[/:?#]/)[0];
  if (!host) return null;
  // Ignore Expo cloud tunnel domains since port 4000 isn't tunneled there
  if (host.endsWith('.exp.direct') || host.endsWith('.ngrok.io') || host.endsWith('.ngrok-free.app')) {
    return null;
  }
  return `http://${host}:${port}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getColorHex(colorName: string): string {
  switch (colorName.toLowerCase()) {
    case 'brown':
    case 'kahawia':
      return '#8B5A2B';
    case 'tan':
      return '#D2B48C';
    case 'black':
    case 'nyeusi':
      return '#0F172A';
    case 'white':
    case 'nyeupe':
      return '#F8FAFC';
    case 'red':
    case 'nyekundu':
      return '#DC2626';
    case 'blue':
      return '#2563EB';
    case 'green':
      return '#059669';
    default:
      return '#7C3AED';
  }
}

export function getCategoryAccent(categoryId: string): { bg: string; fg: string; icon: string } {
  switch (categoryId) {
    case 'bags':
      return { bg: '#EDE9FE', fg: '#5B21B6', icon: 'bag-handle-outline' };
    case 'shoes':
      return { bg: '#DBEAFE', fg: '#1D4ED8', icon: 'footsteps-outline' };
    case 'fashion':
      return { bg: '#FCE7F3', fg: '#BE185D', icon: 'shirt-outline' };
    case 'electronics':
      return { bg: '#E0F2FE', fg: '#0369A1', icon: 'headset-outline' };
    default:
      return { bg: '#F1F5F9', fg: '#334155', icon: 'pricetag-outline' };
  }
}
