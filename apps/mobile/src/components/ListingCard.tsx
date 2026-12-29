import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  I18N_STRINGS,
  type LanguageCode,
  type SellerProfile,
} from '@itafute/shared';
import type { ListingWithSeller } from '../api/client';
import { TOKENS } from '../theme/tokens';
import { formatTzs, getCategoryAccent } from '../utils/format';
import { ServiceProviderCard } from './ServiceProviderCard';

interface ListingCardProps {
  listing: ListingWithSeller['listing'];
  seller: SellerProfile;
  lang: LanguageCode;
  matchBadge?: {
    type: 'verified_identical' | 'visually_similar';
    score: number;
  };
  onPress: () => void;
  onOpenShop?: (sellerId: string) => void;
}

export function ListingCard({ listing, seller, lang, matchBadge, onPress, onOpenShop }: ListingCardProps) {
  if (listing.vertical === 'service') {
    return (
      <ServiceProviderCard
        listing={listing}
        seller={seller}
        lang={lang}
        onPress={onPress}
      />
    );
  }

  const t = I18N_STRINGS[lang];
  const accent = getCategoryAccent(listing.categoryId);
  const isVerified = seller.verificationStatus === 'verified';
  const [imgFailed, setImgFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const primaryImage = listing.imageUrls[0];

  const isVideoItem =
    listing.mediaType === 'reel' || listing.mediaType === 'video' || Boolean(listing.videoUrl);
  const isInstagramItem =
    listing.source === 'instagram' || listing.sourcePlatform === 'instagram';

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.8}>
      {/* Uncluttered Product Photography */}
      <View style={styles.mediaWrap}>
        {primaryImage && !imgFailed ? (
          <Image
            source={{ uri: primaryImage }}
            style={styles.mediaImage}
            resizeMode="cover"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <View style={styles.fallbackMedia}>
            <Ionicons
              name={accent.icon as keyof typeof Ionicons.glyphMap}
              size={24}
              color={TOKENS.color.textMuted}
            />
          </View>
        )}
        <View style={styles.mediaBadges}>
          <View style={styles.leftBadges}>
            {listing.isSponsored ? (
              <View style={styles.sponsoredPill}>
                <Text style={styles.sponsoredPillText}>{listing.sponsorLabel || t.sponsoredBadge}</Text>
              </View>
            ) : isInstagramItem ? (
              <View style={styles.igPill}>
                <Ionicons name="logo-instagram" size={10} color="#FFFFFF" />
                <Text style={styles.sponsoredPillText}>Instagram</Text>
              </View>
            ) : isVerified ? (
              <View style={styles.verifiedOverlayPill}>
                <Text style={styles.verifiedOverlayText}>
                  {lang === 'sw' ? 'Duka la Uhakika' : 'Verified Shop'}
                </Text>
              </View>
            ) : null}
            {isVideoItem ? (
              <View style={styles.videoPill}>
                <Ionicons name="play" size={10} color="#FFFFFF" />
                <Text style={styles.videoPillText}>
                  {listing.mediaType === 'reel' ? t.reelBadge : t.videoBadge}
                </Text>
              </View>
            ) : null}
          </View>

          <TouchableOpacity
            style={styles.heartBtn}
            onPress={() => setSaved((s) => !s)}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={saved ? 'heart' : 'heart-outline'}
              size={20}
              color={saved ? '#E11D48' : '#FFFFFF'}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Quiet Editorial Details & Price Tag Ledger */}
      <View style={styles.body}>
        {matchBadge ? (
          <View style={styles.matchRow}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor:
                    matchBadge.type === 'verified_identical'
                      ? TOKENS.color.positive
                      : TOKENS.color.accent,
                },
              ]}
            />
            <Text style={styles.matchLabel}>
              {matchBadge.type === 'verified_identical' ? t.verifiedIdentical : t.visuallySimilar}
            </Text>
            <Text style={styles.matchScore}>
              {Math.round(matchBadge.score * 100)}% {t.matchScore}
            </Text>
          </View>
        ) : null}

        <View style={styles.shopMetaRow}>
          <TouchableOpacity
            style={styles.shopIdentity}
            disabled={!onOpenShop || seller.id.startsWith('idx-')}
            onPress={() => onOpenShop?.(seller.id)}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 8 }}
          >
            {isVerified ? (
              <View style={[styles.statusDot, { backgroundColor: TOKENS.color.positive }]} />
            ) : null}
            <Text style={styles.shopName} numberOfLines={1}>
              {seller.shopName}
            </Text>
            <Text style={styles.divider}>·</Text>
            <Text style={styles.location} numberOfLines={1}>
              {seller.ward ? `${seller.ward}, ` : ''}
              {seller.district}
            </Text>
          </TouchableOpacity>
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={12} color="#111111" />
            <Text style={styles.ratingText}>{seller.ratingAvg.toFixed(1)}</Text>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {listing.title}
        </Text>

        {listing.aiMatchReason ? (
          <Text style={styles.aiReason} numberOfLines={2}>
            {listing.aiMatchReason}
          </Text>
        ) : null}

        {/* Authenticity Score & Product Specs Strip */}
        {(listing.authenticityScore || listing.condition || (listing.photosCount ?? 0) > 0) ? (
          <View style={styles.trustStrip}>
            {listing.authenticityScore ? (
              <View style={styles.trustMetric}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        listing.authenticityScore >= 75
                          ? TOKENS.color.positive
                          : listing.authenticityScore >= 60
                            ? TOKENS.color.accent
                            : TOKENS.color.negative,
                    },
                  ]}
                />
                <Text style={styles.trustScoreText}>
                  {lang === 'sw' ? 'Uhakika' : 'Trust'} {listing.authenticityScore}/100
                </Text>
              </View>
            ) : null}

            {listing.condition ? (
              <Text style={styles.specMeta}>· {listing.condition}</Text>
            ) : null}

            {listing.photosCount && listing.photosCount > 1 ? (
              <Text style={styles.specMeta}>· {listing.photosCount} photos</Text>
            ) : null}

            {typeof listing.priceDeltaPct === 'number' && listing.priceDeltaPct !== 0 ? (
              <Text
                style={[
                  styles.deltaText,
                  listing.priceDeltaPct < 0 && { color: TOKENS.color.positive },
                  listing.dealLabel === 'verify_price' && { color: TOKENS.color.negative },
                ]}
              >
                {listing.priceDeltaPct > 0 ? `+${listing.priceDeltaPct}%` : `${listing.priceDeltaPct}%`} vs avg
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Signature Dar es Salaam Price Tag Hairline Ledger */}
        <View style={styles.ledgerRow}>
          <View style={styles.priceGroup}>
            <Text style={styles.price}>
              {listing.basePriceTzs > 0
                ? formatTzs(listing.basePriceTzs)
                : lang === 'sw'
                  ? 'Angalia bei kwenye tovuti'
                  : 'Check price on website'}
            </Text>
            <Text style={styles.subPrice}>
              {listing.basePriceTzs > 0
                ? `+ ${formatTzs(listing.deliveryFeeTzs ?? 0)} ${t.deliveryLabel.toLowerCase()} · ${listing.stockQty} ${t.inStock}`
                : listing.sourceLabel ?? seller.shopName}
            </Text>
          </View>

          <View style={styles.actionLink}>
            <Text style={styles.actionText}>
              {listing.canonicalGroupId ? t.comparePrices : t.contactSeller}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={TOKENS.color.accent} />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: TOKENS.color.white,
    gap: 10,
    marginBottom: 8,
  },
  mediaWrap: {
    width: '100%',
    height: 262,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
  },
  mediaImage: {
    width: '100%',
    height: '100%',
  },
  fallbackMedia: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 2,
    paddingTop: 2,
    paddingBottom: 6,
    gap: 4,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  matchLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  matchScore: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  shopMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.space[2],
  },
  shopIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[2],
    flex: 1,
  },
  shopName: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.textSecondary,
    flexShrink: 1,
  },
  divider: {
    fontSize: 13,
    color: TOKENS.color.textMuted,
  },
  location: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '400',
    color: TOKENS.color.textMuted,
    flexShrink: 1,
  },
  ratingText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: TOKENS.color.textPrimary,
  },
  aiReason: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: TOKENS.color.accent,
  },
  trustStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: TOKENS.space[2],
  },
  trustMetric: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[1],
  },
  trustScoreText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
  },
  specMeta: {
    fontSize: 12,
    lineHeight: 16,
    color: TOKENS.color.textMuted,
  },
  deltaText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: TOKENS.type.mono,
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textSecondary,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.space[3],
    marginTop: 4,
  },
  priceGroup: {
    gap: 2,
  },
  price: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textPrimary,
    textDecorationLine: 'underline',
  },
  subPrice: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    fontVariant: TOKENS.type.tabular,
    color: TOKENS.color.textMuted,
  },
  actionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.space[1],
  },
  actionText: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: TOKENS.color.accent,
  },
  mediaBadges: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  leftBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  verifiedOverlayPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  verifiedOverlayText: {
    fontSize: 11,
    fontWeight: '600',
    color: TOKENS.color.textPrimary,
  },
  heartBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(15, 23, 42, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  sponsoredPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  igPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  sponsoredPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#F8FAFC',
    letterSpacing: 0.3,
  },
  videoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(17, 17, 17, 0.82)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  videoPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
