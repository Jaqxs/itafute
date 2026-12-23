import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LanguageCode } from '@itafute/shared';
import { TOKENS } from '../theme/tokens';

export type AppRole = 'customer' | 'seller' | 'creator';

interface RolePickerScreenProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  onSelectRole: (role: AppRole) => void;
}

export function RolePickerScreen({ lang, onChangeLang, onSelectRole }: RolePickerScreenProps) {
  const sw = lang === 'sw';

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Row: Official ITAFUTE Logo & Language */}
      <View style={styles.topRow}>
        <Image
          source={require('../../assets/logo.png')}
          style={{ width: 132, height: 52 }}
          resizeMode="contain"
        />
        <View style={styles.langTrack}>
          <TouchableOpacity
            style={[styles.langCell, lang === 'en' && styles.langCellActive]}
            onPress={() => onChangeLang('en')}
            activeOpacity={0.75}
          >
            <Text style={[styles.langText, lang === 'en' && styles.langTextActive]}>EN</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.langCell, lang === 'sw' && styles.langCellActive]}
            onPress={() => onChangeLang('sw')}
            activeOpacity={0.75}
          >
            <Text style={[styles.langText, lang === 'sw' && styles.langTextActive]}>SW</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Hero Copy */}
      <View style={styles.hero}>
        <Text style={styles.kicker}>{sw ? 'TANZANIA · UNUNUZI WA KISASA' : 'TANZANIA · INTELLIGENT SHOPPING'}</Text>
        <Text style={styles.title}>
          {sw ? 'Ungependa kutumia ITAFUTE vipi leo?' : 'How would you like to use ITAFUTE?'}
        </Text>
        <Text style={styles.subtitle}>
          {sw
            ? 'Unaweza kubadilisha kati ya Mnunuzi na Muuzaji wakati wowote ndani ya programu.'
            : 'Switch between Customer and Seller mode anytime from the top bar.'}
        </Text>
      </View>

      {/* Choice Cards */}
      <View style={styles.cards}>
        <TouchableOpacity
          style={[styles.roleCard, styles.roleCardPrimary]}
          onPress={() => onSelectRole('customer')}
          activeOpacity={0.85}
        >
          <View style={styles.roleCardHeader}>
            <View style={styles.iconCirclePrimary}>
              <Ionicons name="bag-handle-outline" size={24} color={TOKENS.color.white} />
            </View>
            <View style={styles.badgePrimary}>
              <Text style={styles.badgePrimaryText}>{sw ? 'Mnunuzi' : 'Customer'}</Text>
            </View>
          </View>
          <Text style={styles.cardTitle}>
            {sw ? 'Gundua na Nunua Bidhaa' : 'Shop & Discover Products'}
          </Text>
          <Text style={styles.cardDesc}>
            {sw
              ? 'Tazama Reels za maduka, tafuta kwa picha au ITAFUTE HII, linganisha bei nchini Tanzania na uagize na ITAFUTE Boda.'
              : 'Browse curated categories, watch shop Reels, scan photos, compare live prices across Tanzania, and order with ITAFUTE Boda.'}
          </Text>
          <View style={styles.cardFooter}>
            <Text style={styles.ctaTextPrimary}>
              {sw ? 'Endelea kama Mnunuzi' : 'Continue as Customer'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color={TOKENS.color.accent} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.roleCard}
          onPress={() => onSelectRole('seller')}
          activeOpacity={0.85}
        >
          <View style={styles.roleCardHeader}>
            <View style={styles.iconCircleDark}>
              <Ionicons name="storefront-outline" size={24} color={TOKENS.color.white} />
            </View>
            <View style={styles.badgeNeutral}>
              <Text style={styles.badgeNeutralText}>{sw ? 'Muuzaji / Duka' : 'Seller / Shop'}</Text>
            </View>
          </View>
          <Text style={styles.cardTitle}>
            {sw ? 'Simamia Duka Lako' : 'Manage Your Shop & Sales'}
          </Text>
          <Text style={styles.cardDesc}>
            {sw
              ? 'Unganisha Instagram yako mara moja, AI iingize bidhaa na Reels kiotomatiki, ajiri Creators na tuma Boda.'
              : 'Connect Instagram once for automatic AI product import, hire creators for campaigns, quote buyer requests & dispatch Boda.'}
          </Text>
          <View style={styles.cardFooter}>
            <Text style={styles.ctaTextDark}>
              {sw ? 'Endelea kama Muuzaji' : 'Continue as Seller'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color={TOKENS.color.textPrimary} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.roleCard}
          onPress={() => onSelectRole('creator')}
          activeOpacity={0.85}
        >
          <View style={styles.roleCardHeader}>
            <View style={[styles.iconCircleDark, { backgroundColor: '#6D28D9' }]}>
              <Ionicons name="videocam-outline" size={24} color={TOKENS.color.white} />
            </View>
            <View style={[styles.badgePrimary, { backgroundColor: '#F3EEFF' }]}>
              <Text style={[styles.badgePrimaryText, { color: '#6D28D9' }]}>
                {sw ? 'Creator / Influencer' : 'Creator Studio'}
              </Text>
            </View>
          </View>
          <Text style={styles.cardTitle}>
            {sw ? 'Pata Kampeni za Kulipwa' : 'Collaborate & Earn as a Creator'}
          </Text>
          <Text style={styles.cardDesc}>
            {sw
              ? 'Onyesha portfolio yako, pokea mialiko ya kampeni kutoka maduka ya Tanzania, wasilisha video na ulipwe kwa usalama kupitia ITAFUTE.'
              : 'Showcase your portfolio, receive paid brand campaign briefs, submit videos directly, and get paid securely through ITAFUTE.'}
          </Text>
          <View style={styles.cardFooter}>
            <Text style={[styles.ctaTextPrimary, { color: '#6D28D9' }]}>
              {sw ? 'Endelea kama Creator' : 'Continue as Creator'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color="#6D28D9" />
          </View>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: TOKENS.color.bg,
  },
  content: {
    padding: TOKENS.space[5],
    paddingTop: TOKENS.space[4],
    paddingBottom: TOKENS.space[10],
    gap: TOKENS.space[6],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
    backgroundColor: TOKENS.color.accent,
  },
  wordmark: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: TOKENS.color.textPrimary,
  },
  langTrack: {
    flexDirection: 'row',
    backgroundColor: TOKENS.color.raised,
    borderRadius: TOKENS.radius.control,
    padding: 2,
  },
  langCell: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  langCellActive: {
    backgroundColor: TOKENS.color.surface,
  },
  langText: {
    fontSize: 12,
    fontWeight: '600',
    color: TOKENS.color.textMuted,
  },
  langTextActive: {
    color: TOKENS.color.textPrimary,
  },
  hero: {
    gap: TOKENS.space[2],
    marginTop: TOKENS.space[2],
  },
  kicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: TOKENS.color.accent,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: TOKENS.color.textPrimary,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  cards: {
    gap: TOKENS.space[4],
  },
  roleCard: {
    backgroundColor: TOKENS.color.surface,
    borderRadius: TOKENS.radius.panel,
    borderWidth: 1,
    borderColor: TOKENS.color.hairlineStrong,
    padding: TOKENS.space[5],
    gap: TOKENS.space[3],
    ...TOKENS.shadow.subtle,
  },
  roleCardPrimary: {
    borderColor: 'rgba(91, 33, 182, 0.28)',
  },
  roleCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCirclePrimary: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: TOKENS.color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleDark: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#1E1B4B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePrimary: {
    backgroundColor: TOKENS.color.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgePrimaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: TOKENS.color.accent,
  },
  badgeNeutral: {
    backgroundColor: TOKENS.color.raised,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeNeutralText: {
    fontSize: 12,
    fontWeight: '600',
    color: TOKENS.color.textSecondary,
  },
  cardTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: TOKENS.color.textPrimary,
  },
  cardDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: TOKENS.color.textSecondary,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: TOKENS.space[2],
    paddingTop: TOKENS.space[3],
    borderTopWidth: 1,
    borderTopColor: TOKENS.color.hairline,
  },
  ctaTextPrimary: {
    fontSize: 15,
    fontWeight: '600',
    color: TOKENS.color.accent,
  },
  ctaTextDark: {
    fontSize: 15,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
  },
});
