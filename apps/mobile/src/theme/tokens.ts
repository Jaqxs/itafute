import { Platform } from 'react-native';

/**
 * Unslop design tokens for ITAFUTE (Dar es Salaam).
 * Warm light neutral ramp derived from sunlit market stalls, textiles, and paper price tags.
 * Brand accent (#5B21B6) is reserved strictly for primary actions, active selection, and best-price emphasis.
 *
 * Adapted from unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.
 */
export const TOKENS = {
  color: {
    bg: '#F7F4EE',
    surface: '#FDFBF7',
    raised: '#EFE9DF',
    hairline: 'rgba(31, 27, 22, 0.08)',
    hairlineStrong: 'rgba(31, 27, 22, 0.14)',
    textPrimary: '#1F1B16',
    textSecondary: '#5E554A',
    textMuted: '#7B7266',
    accent: '#5B21B6',
    accentSoft: 'rgba(91, 33, 182, 0.08)',
    positive: '#16A34A',
    negative: '#DC2626',
    white: '#FFFFFF',
  },
  space: {
    1: 4,
    2: 8,
    3: 12,
    4: 16,
    5: 20,
    6: 24,
    8: 32,
    10: 40,
    11: 44,
    12: 48,
  },
  radius: {
    tag: 6,
    control: 8,
    input: 10,
    card: 16,
    panel: 20,
  },
  type: {
    mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    tabular: ['tabular-nums'] as ('tabular-nums')[],
  },
  shadow: {
    subtle: {
      shadowColor: '#1F1B16',
      shadowOpacity: 0.05,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
      elevation: 1,
    },
  },
} as const;
