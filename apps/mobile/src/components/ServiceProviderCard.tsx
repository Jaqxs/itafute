import React, { useState } from 'react';
import { Image, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getCategoryById,
  getCategoryLabel,
  type LanguageCode,
  type SellerProfile,
} from '@itafute/shared';
import type { ListingWithSeller } from '../api/client';
import { formatTzs } from '../utils/format';

interface ServiceProviderCardProps {
  listing: ListingWithSeller['listing'];
  seller: SellerProfile;
  lang: LanguageCode;
  inquiryContext?: string;
  onPress: () => void;
}

function getSourceMeta(
  listing: ListingWithSeller['listing'],
  sw: boolean,
): { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; cta: string } {
  const platform = listing.sourcePlatform;
  const labelRaw = listing.sourceLabel ?? '';
  const url = listing.sourceUrl ?? '';

  if (platform === 'instagram' || listing.source === 'instagram' || url.includes('instagram.com')) {
    return {
      label: 'Instagram',
      icon: 'logo-instagram',
      color: '#BE185D',
      bg: '#FDF2F8',
      cta: 'Instagram',
    };
  }
  if (labelRaw === 'Google Maps' || labelRaw === 'OpenStreetMap TZ' || url.includes('google.com/maps')) {
    return {
      label: sw ? 'Eneo Halisi' : 'Verified Map',
      icon: 'location',
      color: '#047857',
      bg: '#ECFDF5',
      cta: sw ? 'Ramani' : 'Directions',
    };
  }
  if (platform === 'web') {
    const isTz = /\.tz\b/i.test(labelRaw) || /\.tz\b/i.test(url);
    const cleanDomain = labelRaw.replace(/\s*\(TZ Web\)\s*/i, '').trim();
    return {
      label: isTz ? cleanDomain || 'Official .co.tz' : cleanDomain || 'Website',
      icon: 'globe-outline',
      color: '#1D4ED8',
      bg: '#EFF6FF',
      cta: sw ? 'Tovuti' : 'Website',
    };
  }
  if (platform === 'jiji') {
    return {
      label: sw ? ' Tangazo' : 'Directory',
      icon: 'briefcase-outline',
      color: '#475569',
      bg: '#F1F5F9',
      cta: sw ? 'Fungua' : 'View',
    };
  }
  return {
    label: sw ? 'ITAFUTE Rasmi' : 'ITAFUTE Studio',
    icon: 'shield-checkmark',
    color: '#1D4ED8',
    bg: '#EFF6FF',
    cta: sw ? 'Weka Miadi' : 'Details',
  };
}

function getInitials(name: string): string {
  const clean = name.replace(/^@/, '').trim();
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return 'SV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatLocationMode(mode?: string, sw = false): string | null {
  if (mode === 'mobile_home') return sw ? 'Huduma Nyumbani' : 'Home / On-Site';
  if (mode === 'online') return sw ? 'Mtandaoni' : 'Online / Remote';
  if (mode === 'in_studio') return sw ? 'Studio / Ofisini' : 'Studio & On-Site';
  return null;
}

function formatPricingSuffix(model?: string): string {
  if (model === 'hourly') return '/hr';
  if (model === 'daily') return '/day';
  return '';
}

export function ServiceProviderCard({
  listing,
  seller,
  lang,
  inquiryContext,
  onPress,
}: ServiceProviderCardProps) {
  const sw = lang === 'sw';
  const [imgFailed, setImgFailed] = useState(false);

  const catMeta = getCategoryById(listing.categoryId);
  const categoryLabel = getCategoryLabel(listing.categoryId, lang);
  const sourceMeta = getSourceMeta(listing, sw);
  const heroThumb = listing.imageUrls?.[0] || catMeta?.imageUrl;
  const phone = seller.whatsappNumber?.trim() || '';
  const isVerified = seller.verificationStatus === 'verified';
  const locModeLabel = formatLocationMode(listing.serviceLocationMode, sw);

  const cleanShopName = seller.shopName.replace(/\s*-\s*Instagram$/i, '').trim();
  const showDistinctHeadline =
    listing.title &&
    listing.title.toLowerCase() !== cleanShopName.toLowerCase() &&
    !listing.title.toLowerCase().startsWith(`${cleanShopName.toLowerCase()} —`);

  const summaryText =
    listing.description && listing.description.toLowerCase() !== listing.title.toLowerCase()
      ? listing.description
      : listing.title;

  function handleWhatsApp() {
    if (!phone) return;
    const digits = phone.replace(/[^\d]/g, '');
    const normalized = digits.startsWith('0') ? `255${digits.slice(1)}` : digits;
    const topic = inquiryContext?.trim() || listing.title || categoryLabel;
    const text = sw
      ? `Habari ${cleanShopName}, nimeona huduma yenu kwenye ITAFUTE (${topic}). Naomba kujua upatikanaji na gharama.`
      : `Hello ${cleanShopName}, I found your service on ITAFUTE (${topic}). Could you share your availability and rates?`;
    Linking.openURL(`https://wa.me/${normalized}?text=${encodeURIComponent(text)}`).catch(() => {});
  }

  function handleCall() {
    if (!phone) return;
    Linking.openURL(`tel:${phone}`).catch(() => {});
  }

  function handlePrimaryAction() {
    if (listing.sourceUrl) {
      Linking.openURL(listing.sourceUrl).catch(() => onPress());
      return;
    }
    onPress();
  }

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.86}>
      {/* Top Editorial Identity Row */}
      <View style={styles.topRow}>
        <View style={styles.thumbWrap}>
          {heroThumb && !imgFailed ? (
            <Image
              source={{ uri: heroThumb }}
              style={styles.thumbImg}
              resizeMode="cover"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <View style={styles.thumbMonogram}>
              <Text style={styles.thumbMonogramText}>{getInitials(cleanShopName)}</Text>
            </View>
          )}
          <View style={[styles.sourceCornerBadge, { backgroundColor: sourceMeta.bg }]}>
            <Ionicons name={sourceMeta.icon} size={12} color={sourceMeta.color} />
          </View>
        </View>

        <View style={styles.identityCol}>
          {/* Category + Source Pills */}
          <View style={styles.pillRow}>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryPillText} numberOfLines={1}>
                {categoryLabel}
              </Text>
            </View>
            <View style={[styles.sourcePill, { backgroundColor: sourceMeta.bg }]}>
              <Ionicons name={sourceMeta.icon} size={10} color={sourceMeta.color} />
              <Text style={[styles.sourcePillText, { color: sourceMeta.color }]} numberOfLines={1}>
                {sourceMeta.label.trim()}
              </Text>
            </View>
          </View>

          {/* Provider Name */}
          <View style={styles.nameRow}>
            <Text style={styles.providerName} numberOfLines={1}>
              {cleanShopName}
            </Text>
            {isVerified ? (
              <Ionicons name="checkmark-circle" size={15} color="#1D4ED8" />
            ) : null}
          </View>

          {/* Location + Rating */}
          <View style={styles.locRow}>
            <Ionicons name="location-outline" size={13} color="#64748B" />
            <Text style={styles.locText} numberOfLines={1}>
              {seller.ward && seller.ward.toLowerCase() !== seller.district.toLowerCase()
                ? `${seller.ward}, ${seller.district}`
                : seller.district}
            </Text>
            <Text style={styles.dotSep}>·</Text>
            <Ionicons name="star" size={11} color="#F59E0B" />
            <Text style={styles.ratingText}>{seller.ratingAvg.toFixed(1)}</Text>
          </View>
        </View>
      </View>

      {/* Clean Service Specialty & Bio */}
      <View style={styles.bioSection}>
        {showDistinctHeadline ? (
          <Text style={styles.headlineText} numberOfLines={1}>
            {listing.title}
          </Text>
        ) : null}
        {summaryText ? (
          <Text style={styles.summaryText} numberOfLines={2}>
            {summaryText}
          </Text>
        ) : null}

        {/* Service Attribute Chips */}
        <View style={styles.chipsRow}>
          {seller.instagramHandle ? (
            <View style={styles.metaChip}>
              <Text style={styles.metaChipText}>{seller.instagramHandle}</Text>
            </View>
          ) : null}
          {listing.serviceDuration ? (
            <View style={styles.metaChip}>
              <Ionicons name="time-outline" size={11} color="#475569" />
              <Text style={styles.metaChipText}>{listing.serviceDuration}</Text>
            </View>
          ) : null}
          {locModeLabel ? (
            <View style={styles.metaChip}>
              <Text style={styles.metaChipText}>{locModeLabel}</Text>
            </View>
          ) : null}
          {phone ? (
            <View style={[styles.metaChip, { backgroundColor: '#F0FDF4' }]}>
              <Ionicons name="call-outline" size={11} color="#15803D" />
              <Text style={[styles.metaChipText, { color: '#15803D' }]}>
                {sw ? 'Mawasiliano ya Moja kwa Moja' : 'Direct Phone'}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Bottom Rate & Direct Access Bar */}
      <View style={styles.footerBar}>
        <View style={styles.rateBlock}>
          <Text style={styles.rateCaption}>
            {listing.basePriceTzs > 0
              ? listing.pricingModel === 'starting_from'
                ? sw ? 'Kuanzia' : 'Starting from'
                : sw ? 'Gharama' : 'Service rate'
              : sw ? 'Makadirio' : 'Pricing'}
          </Text>
          <Text style={styles.rateValue}>
            {listing.basePriceTzs > 0
              ? `${formatTzs(listing.basePriceTzs)}${formatPricingSuffix(listing.pricingModel)}`
              : sw ? 'Uliza Bei / Ofa' : 'Request Quote'}
          </Text>
        </View>

        <View style={styles.actionsRow}>
          {phone ? (
            <>
              <TouchableOpacity
                style={styles.iconCircleBtn}
                onPress={handleCall}
                activeOpacity={0.8}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Ionicons name="call-outline" size={15} color="#0F172A" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.whatsappPillBtn}
                onPress={handleWhatsApp}
                activeOpacity={0.82}
              >
                <Ionicons name="logo-whatsapp" size={14} color="#047857" />
                <Text style={styles.whatsappPillText}>WhatsApp</Text>
              </TouchableOpacity>
            </>
          ) : null}

          <TouchableOpacity
            style={styles.primaryPillBtn}
            onPress={handlePrimaryAction}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryPillText}>{sourceMeta.cta}</Text>
            <Ionicons
              name={listing.sourceUrl ? 'arrow-up-outline' : 'chevron-forward'}
              size={13}
              color="#FFFFFF"
              style={listing.sourceUrl ? { transform: [{ rotate: '45deg' }] } : undefined}
            />
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    padding: 14,
    paddingBottom: 10,
    gap: 12,
    alignItems: 'center',
  },
  thumbWrap: {
    width: 74,
    height: 74,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
  },
  thumbMonogram: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbMonogramText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  sourceCornerBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCol: {
    flex: 1,
    gap: 4,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  categoryPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  categoryPillText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#334155',
  },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    maxWidth: 155,
  },
  sourcePillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  providerName: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locText: {
    fontSize: 12.5,
    color: '#64748B',
    flexShrink: 1,
  },
  dotSep: {
    fontSize: 12,
    color: '#94A3B8',
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  bioSection: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 6,
  },
  headlineText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1E293B',
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 18.5,
    color: '#475569',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#475569',
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  rateBlock: {
    gap: 1,
    flexShrink: 1,
  },
  rateCaption: {
    fontSize: 10.5,
    fontWeight: '500',
    color: '#64748B',
  },
  rateValue: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  whatsappPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  whatsappPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#047857',
  },
  primaryPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: '#0F172A',
  },
  primaryPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
