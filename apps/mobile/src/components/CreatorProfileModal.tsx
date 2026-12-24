import React, { useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CreatorPortfolioItem, CreatorProfile, LanguageCode } from '@itafute/shared';
import { formatTzs } from '../utils/format';

interface CreatorProfileModalProps {
  visible: boolean;
  creator: CreatorProfile | null;
  lang?: LanguageCode;
  isFavorite?: boolean;
  onToggleFavorite?: (creatorId: string) => void;
  onInvite?: (creator: CreatorProfile, selectedPriceTzs?: number, serviceTitle?: string) => void;
  onEditCover?: () => void;
  onClose: () => void;
}

const INK = '#0F172A';
const SLATE = '#334155';
const MUTED = '#64748B';
const BORDER = '#E2E8F0';
const SURFACE = '#F8FAFC';
const ACCENT = '#5B21B6';
const ACCENT_SOFT = '#F5F3FF';
const ACCENT_BORDER = '#DDD6FE';

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(n);
}

function capitalize(word: string): string {
  if (!word) return '';
  return word[0].toUpperCase() + word.slice(1);
}

interface ServiceTierItem {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  titleEn: string;
  titleSw: string;
  formatEn: string;
  formatSw: string;
  deliverablesEn: string[];
  deliverablesSw: string[];
  badgeEn?: string;
  badgeSw?: string;
  priceTzs: number;
  featured?: boolean;
}

export function CreatorProfileModal({
  visible,
  creator,
  lang = 'en',
  isFavorite = false,
  onToggleFavorite,
  onInvite,
  onEditCover,
  onClose,
}: CreatorProfileModalProps) {
  const sw = lang === 'sw';
  const [previewMedia, setPreviewMedia] = useState<CreatorPortfolioItem | null>(null);

  if (!creator) return null;

  const baseRate = Math.max(10000, creator.startingPriceTzs || 150000);
  const rates = creator.serviceRates ?? {};

  // Dedicated cover photo first; fallback to an image portfolio item (never stretch 1:1 avatar)
  const coverUri =
    creator.coverImageUrl?.trim() ||
    creator.portfolio.find((p) => p.kind === 'image' && p.thumbnailUrl)?.thumbnailUrl ||
    '';

  const serviceTiers: ServiceTierItem[] = [
    {
      key: 'reel',
      icon: 'film-outline',
      titleEn: 'Short-Form Video (Reel / TikTok)',
      titleSw: 'Video Fupi (Reel / TikTok)',
      formatEn: '15–60 sec · Vertical 9:16 HD',
      formatSw: 'Sekunde 15–60 · Video ya Wima HD',
      deliverablesEn: ['Original script & hook', 'Full edit & sound', '1 revision included'],
      deliverablesSw: ['Script na utangulizi halisi', 'Uhariri kamili HD', 'Marekebisho 1'],
      badgeEn: 'Most Booked',
      badgeSw: 'Maarufu Zaidi',
      priceTzs: rates.reel && rates.reel >= 10000 ? rates.reel : baseRate,
    },
    {
      key: 'story',
      icon: 'layers-outline',
      titleEn: 'Story Set (3 Sequential Frames)',
      titleSw: 'Seti ya Stories ( Vipande 3 )',
      formatEn: 'Instagram / TikTok Stories · 24h live',
      formatSw: 'Stories za IG / TikTok · Saa 24 hewani',
      deliverablesEn: ['3 story frames', 'Clickable link & @tag', 'Direct CTA'],
      deliverablesSw: ['Stories 3 mfululizo', 'Link na @tag ya duka', 'Wito wa kununua'],
      priceTzs: rates.story && rates.story >= 5000 ? rates.story : Math.round(baseRate * 0.45),
    },
    {
      key: 'photoshoot',
      icon: 'camera-outline',
      titleEn: 'Editorial Feed Photo Post',
      titleSw: 'Picha za Bidhaa Kwenye Feed',
      formatEn: '2–4 high-res photos · Styled carousel',
      formatSw: 'Picha 2–4 zenye ubora · Carousel',
      deliverablesEn: ['Styled product shots', 'Caption & hashtags', 'Brand tag'],
      deliverablesSw: ['Picha zenye muonekano bora', 'Maelezo na hashtags', 'Tag ya biashara'],
      priceTzs: rates.photoshoot && rates.photoshoot >= 5000 ? rates.photoshoot : Math.round(baseRate * 0.65),
    },
    ...(creator.servicesOffered?.includes('review') || (rates.review && rates.review >= 10000)
      ? [
          {
            key: 'review',
            icon: 'videocam-outline' as const,
            titleEn: 'In-Depth Product Review & Demo',
            titleSw: ' Uchambuzi na Onyesho la Bidhaa',
            formatEn: '60–90 sec · Detailed unboxing & test',
            formatSw: 'Sekunde 60–90 · Maelezo ya kina',
            deliverablesEn: ['Hands-on demonstration', 'Key benefits breakdown', 'Pinned link'],
            deliverablesSw: ['Onyesho la matumizi', 'Faida kuu za bidhaa', 'Link ya moja kwa moja'],
            priceTzs: rates.review && rates.review >= 10000 ? rates.review : Math.round(baseRate * 1.25),
          },
        ]
      : []),
    {
      key: 'package',
      icon: 'briefcase-outline',
      titleEn: 'Full Campaign Package',
      titleSw: 'Kifurushi Kamili cha Kampeni',
      formatEn: '1 Reel/TikTok + 3 Stories + Feed Carousel',
      formatSw: 'Video 1 + Stories 3 + Picha za Feed',
      deliverablesEn: ['Multi-platform posting', '7–30 day live link', 'Brand repost rights'],
      deliverablesSw: ['Mitandao mingi', 'Link hewani siku 7–30', 'Ruhusa ya kutumia video'],
      badgeEn: 'Best Value',
      badgeSw: 'Thamani Bora',
      priceTzs: rates.package && rates.package >= 10000 ? rates.package : Math.round(baseRate * 2.2),
      featured: true,
    },
  ];

  function openExternalLink(url?: string) {
    if (!url) return;
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    Linking.openURL(normalized).catch(() => {
      Alert.alert(sw ? 'Kiungo' : 'Link', url);
    });
  }

  function handleOpenPortfolioItem(item: CreatorPortfolioItem) {
    if (item.kind === 'image' || item.thumbnailUrl.startsWith('data:image')) {
      setPreviewMedia(item);
      return;
    }
    const target = item.mediaUrl || item.thumbnailUrl;
    if (target) openExternalLink(target);
  }

  const socialLinks: Array<{
    key: string;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    url: string;
  }> = [];
  if (creator.instagramUrl) {
    socialLinks.push({
      key: 'ig',
      label: 'Instagram',
      icon: 'logo-instagram',
      color: '#C026D3',
      url: creator.instagramUrl,
    });
  }
  if (creator.tiktokUrl) {
    socialLinks.push({
      key: 'tt',
      label: 'TikTok',
      icon: 'logo-tiktok',
      color: '#0F172A',
      url: creator.tiktokUrl,
    });
  }
  if (creator.youtubeUrl) {
    socialLinks.push({
      key: 'yt',
      label: 'YouTube',
      icon: 'logo-youtube',
      color: '#DC2626',
      url: creator.youtubeUrl,
    });
  }
  if (creator.twitterUrl) {
    socialLinks.push({
      key: 'tw',
      label: 'X / Twitter',
      icon: 'logo-twitter',
      color: '#0284C7',
      url: creator.twitterUrl,
    });
  }
  if (creator.facebookUrl) {
    socialLinks.push({
      key: 'fb',
      label: 'Facebook',
      icon: 'logo-facebook',
      color: '#1D4ED8',
      url: creator.facebookUrl,
    });
  }

  const isAvailable = creator.availability === 'available';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* =============================================================== */}
          {/* 1. WIDE 16:9 COVER BANNER (PROPER FORMAT, NEVER STRETCHED ICON) */}
          {/* =============================================================== */}
          <View style={styles.coverContainer}>
            {coverUri ? (
              <Image source={{ uri: coverUri }} style={styles.coverImage} resizeMode="cover" />
            ) : (
              <View style={styles.coverArchitecturalFallback}>
                <View style={styles.coverPatternOrbOne} />
                <View style={styles.coverPatternOrbTwo} />
                <View style={styles.coverWatermarkRow}>
                  <Ionicons name="film-outline" size={15} color="rgba(255,255,255,0.72)" />
                  <Text style={styles.coverWatermarkText}>ITAFUTE CREATOR STUDIO</Text>
                </View>
              </View>
            )}

            {/* Top subtle contrast bar for floating controls */}
            <View style={styles.coverTopOverlay}>
              <TouchableOpacity style={styles.floatingCircleBtn} onPress={onClose} activeOpacity={0.82}>
                <Ionicons name="chevron-back" size={21} color="#FFFFFF" />
              </TouchableOpacity>

              <View style={styles.floatingRightGroup}>
                {onEditCover ? (
                  <TouchableOpacity style={styles.floatingPillBtn} onPress={onEditCover} activeOpacity={0.85}>
                    <Ionicons name="camera-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.floatingPillText}>
                      {sw ? 'Badili Cover' : 'Edit Cover'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {onToggleFavorite ? (
                  <TouchableOpacity
                    style={styles.floatingCircleBtn}
                    onPress={() => onToggleFavorite(creator.id)}
                    activeOpacity={0.82}
                  >
                    <Ionicons
                      name={isFavorite ? 'heart' : 'heart-outline'}
                      size={19}
                      color={isFavorite ? '#FB7185' : '#FFFFFF'}
                    />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>

          {/* =============================================================== */}
          {/* 2. IDENTITY HEADER (OVERLAPPING AVATAR + STATUS + NICHES)       */}
          {/* =============================================================== */}
          <View style={styles.bodyWrap}>
            <View style={styles.identityTopRow}>
              <View style={styles.avatarRing}>
                {creator.avatarUrl ? (
                  <Image source={{ uri: creator.avatarUrl }} style={styles.avatarImg} resizeMode="cover" />
                ) : (
                  <View style={[styles.avatarImg, styles.avatarFallback]}>
                    <Text style={styles.avatarFallbackText}>
                      {creator.displayName.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                )}
                {creator.verificationStatus === 'verified' ? (
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                  </View>
                ) : null}
              </View>

              <View style={styles.availabilityWrap}>
                <View
                  style={[
                    styles.availabilityPill,
                    !isAvailable && styles.availabilityPillBusy,
                  ]}
                >
                  <View
                    style={[
                      styles.availabilityDot,
                      { backgroundColor: isAvailable ? '#10B981' : '#F59E0B' },
                    ]}
                  />
                  <Text
                    style={[
                      styles.availabilityText,
                      !isAvailable && { color: '#B45309' },
                    ]}
                  >
                    {isAvailable
                      ? sw ? 'Anapatikana' : 'Available for Booking'
                      : sw ? 'Ana Kazi kwa Sasa' : 'Currently Booked'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Name, Handle, Location & Niche Chips */}
            <View style={styles.identityMetaBlock}>
              <View style={styles.nameRow}>
                <Text style={styles.displayName} numberOfLines={1}>
                  {creator.displayName}
                </Text>
                {creator.verificationStatus === 'verified' ? (
                  <Ionicons name="checkmark-circle" size={19} color={ACCENT} />
                ) : null}
              </View>

              <View style={styles.handleLocRow}>
                <Text style={styles.handleText}>{creator.handle}</Text>
                <Text style={styles.dotSep}>·</Text>
                <Ionicons name="location-outline" size={14} color={MUTED} />
                <Text style={styles.locationText}>{creator.location}, Tanzania</Text>
              </View>

              {creator.categories.length > 0 ? (
                <View style={styles.nichePillsRow}>
                  {creator.categories.map((cat) => (
                    <View key={cat} style={styles.nichePill}>
                      <Text style={styles.nichePillText}>{capitalize(cat)}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>

            {/* Primary CTA Row */}
            {(onInvite || creator.sampleVideoUrl) ? (
              <View style={styles.primaryActionsRow}>
                {onInvite ? (
                  <TouchableOpacity
                    style={styles.invitePrimaryBtn}
                    onPress={() => onInvite(creator, baseRate)}
                    activeOpacity={0.86}
                  >
                    <Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.invitePrimaryText}>
                      {sw ? 'Mwalike Kwenye Kampeni' : 'Invite to Campaign'}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {creator.sampleVideoUrl ? (
                  <TouchableOpacity
                    style={[
                      styles.watchSecondaryBtn,
                      !onInvite && { flex: 1, backgroundColor: INK, borderColor: INK },
                    ]}
                    onPress={() => openExternalLink(creator.sampleVideoUrl)}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name="play-circle-outline"
                      size={18}
                      color={!onInvite ? '#FFFFFF' : INK}
                    />
                    <Text
                      style={[
                        styles.watchSecondaryText,
                        !onInvite && { color: '#FFFFFF' },
                      ]}
                    >
                      {sw ? 'Tazama Sampuli' : 'Sample Reel'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {/* =============================================================== */}
            {/* 3. BALANCED 4-COLUMN METRICS CARD                               */}
            {/* =============================================================== */}
            <View style={styles.metricsCard}>
              <View style={styles.metricCell}>
                <Text style={styles.metricValue}>{formatCompactCount(creator.followersCount)}</Text>
                <Text style={styles.metricLabel}>{sw ? 'Wafuasi' : 'Followers'}</Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metricCell}>
                <Text style={styles.metricValue}>{creator.engagementRate}%</Text>
                <Text style={styles.metricLabel}>Engagement</Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metricCell}>
                <Text style={styles.metricValue}>{creator.completedCampaigns}</Text>
                <Text style={styles.metricLabel}>{sw ? 'Kampeni' : 'Campaigns'}</Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metricCell}>
                <View style={styles.ratingInline}>
                  <Text style={styles.metricValue}>{creator.ratingAvg.toFixed(1)}</Text>
                  <Ionicons name="star" size={13} color="#F59E0B" />
                </View>
                <Text style={styles.metricLabel}>{sw ? 'Alama' : 'Rating'}</Text>
              </View>
            </View>

            {/* =============================================================== */}
            {/* 4. ABOUT & CONNECTED SOCIAL CHANNELS                            */}
            {/* =============================================================== */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>{sw ? 'Kuhusu Creator' : 'About'}</Text>
              <Text style={styles.bioText}>
                {creator.bio?.trim() || (sw ? 'Creator wa maudhui Tanzania kupitia ITAFUTE.' : 'Tanzanian content creator available for brand collaborations on ITAFUTE.')}
              </Text>

              {socialLinks.length > 0 ? (
                <View style={styles.socialsWrap}>
                  {socialLinks.map((soc) => (
                    <TouchableOpacity
                      key={soc.key}
                      style={styles.socialPill}
                      onPress={() => openExternalLink(soc.url)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name={soc.icon} size={15} color={soc.color} />
                      <Text style={styles.socialPillText}>{soc.label}</Text>
                      <Ionicons name="open-outline" size={12} color={MUTED} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>

            {/* =============================================================== */}
            {/* 5. SERVICES & RATES — WELL-SIZED EDITORIAL TIER CARDS           */}
            {/* =============================================================== */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionHeading}>
                    {sw ? 'Huduma na Viwango vya Bei' : 'Services & Rates'}
                  </Text>
                  <Text style={styles.sectionSubheading}>
                    {sw
                      ? 'Chagua huduma unayohitaji — malipo yanalindwa na ITAFUTE'
                      : 'Clear deliverables & transparent TZS pricing'}
                  </Text>
                </View>
                <View style={styles.escrowBadge}>
                  <Ionicons name="shield-checkmark-outline" size={13} color="#15803D" />
                  <Text style={styles.escrowBadgeText}>
                    {sw ? 'Malipo Salama' : 'Protected'}
                  </Text>
                </View>
              </View>

              <View style={styles.servicesStack}>
                {serviceTiers.map((tier) => {
                  const badge = sw ? tier.badgeSw : tier.badgeEn;
                  const deliverables = sw ? tier.deliverablesSw : tier.deliverablesEn;
                  return (
                    <TouchableOpacity
                      key={tier.key}
                      activeOpacity={onInvite ? 0.85 : 1}
                      disabled={!onInvite}
                      onPress={() =>
                        onInvite?.(
                          creator,
                          tier.priceTzs,
                          sw ? tier.titleSw : tier.titleEn,
                        )
                      }
                      style={[
                        styles.serviceCard,
                        tier.featured && styles.serviceCardFeatured,
                      ]}
                    >
                      {/* Top Row: Crisp Vector Icon + Service Title/Format + Price */}
                      <View style={styles.serviceTopRow}>
                        <View
                          style={[
                            styles.serviceIconTile,
                            tier.featured && styles.serviceIconTileFeatured,
                          ]}
                        >
                          <Ionicons
                            name={tier.icon}
                            size={22}
                            color={tier.featured ? '#FFFFFF' : ACCENT}
                          />
                        </View>

                        <View style={styles.serviceTitleCol}>
                          {badge ? (
                            <View
                              style={[
                                styles.serviceBadgePill,
                                tier.featured && styles.serviceBadgePillFeatured,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.serviceBadgeText,
                                  tier.featured && styles.serviceBadgeTextFeatured,
                                ]}
                              >
                                {badge}
                              </Text>
                            </View>
                          ) : null}
                          <Text style={styles.serviceTitleText}>
                            {sw ? tier.titleSw : tier.titleEn}
                          </Text>
                          <Text style={styles.serviceFormatText}>
                            {sw ? tier.formatSw : tier.formatEn}
                          </Text>
                        </View>

                        <View style={styles.servicePriceBox}>
                          <Text style={styles.servicePriceCaption}>
                            {sw ? 'Kuanzia' : 'Starting at'}
                          </Text>
                          <Text
                            style={[
                              styles.servicePriceValue,
                              tier.featured && { color: ACCENT },
                            ]}
                          >
                            {formatTzs(tier.priceTzs)}
                          </Text>
                        </View>
                      </View>

                      {/* Clean Divider + Deliverables & Book Action */}
                      <View style={styles.serviceDivider} />

                      <View style={styles.serviceBottomRow}>
                        <View style={styles.deliverablesWrap}>
                          {deliverables.map((item) => (
                            <View key={item} style={styles.deliverableChip}>
                              <Ionicons
                                name="checkmark-circle-outline"
                                size={13}
                                color={tier.featured ? ACCENT : '#059669'}
                              />
                              <Text style={styles.deliverableText}>{item}</Text>
                            </View>
                          ))}
                        </View>

                        {onInvite ? (
                          <View style={styles.selectServicePill}>
                            <Text style={styles.selectServiceText}>
                              {sw ? 'Chagua' : 'Book'}
                            </Text>
                            <Ionicons name="arrow-forward" size={12} color={ACCENT} />
                          </View>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* =============================================================== */}
            {/* 6. PORTFOLIO & RECENT WORK                                      */}
            {/* =============================================================== */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderBetween}>
                <Text style={styles.sectionHeading}>
                  {sw ? 'Kazi za Hivi Karibuni' : 'Portfolio & Recent Work'}
                </Text>
                <View style={styles.countChip}>
                  <Text style={styles.countChipText}>{creator.portfolio.length}</Text>
                </View>
              </View>

              {creator.portfolio.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.portfolioRow}
                >
                  {creator.portfolio.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={styles.portfolioCard}
                      onPress={() => handleOpenPortfolioItem(item)}
                      activeOpacity={0.88}
                    >
                      <Image
                        source={{ uri: item.thumbnailUrl }}
                        style={styles.portfolioImg}
                        resizeMode="cover"
                      />
                      <View style={styles.portfolioKindBadge}>
                        <Ionicons
                          name={item.kind === 'video' ? 'play' : 'image-outline'}
                          size={12}
                          color="#FFFFFF"
                        />
                        <Text style={styles.portfolioKindText}>
                          {item.kind === 'video' ? 'Video' : 'Photo'}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : (
                <View style={styles.emptyPortfolioBox}>
                  <Ionicons name="images-outline" size={22} color={MUTED} />
                  <Text style={styles.emptyPortfolioText}>
                    {sw
                      ? 'Creator huyu bado hajapakia kazi za sampuli kwenye kwingineko.'
                      : 'No portfolio samples uploaded yet.'}
                  </Text>
                </View>
              )}
            </View>

            {/* =============================================================== */}
            {/* 7. AUDIENCE & COLLABORATION INSIGHTS                            */}
            {/* =============================================================== */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>
                {sw ? 'Taarifa za Hadhira' : 'Audience & Collaboration'}
              </Text>
              <View style={styles.insightsGrid}>
                <View style={styles.insightCard}>
                  <View style={styles.insightIconCircle}>
                    <Ionicons name="location-outline" size={17} color={ACCENT} />
                  </View>
                  <Text style={styles.insightLabel}>{sw ? 'Soko Kuu' : 'Primary Market'}</Text>
                  <Text style={styles.insightValue} numberOfLines={1}>
                    {creator.location}, TZ
                  </Text>
                </View>

                <View style={styles.insightCard}>
                  <View style={styles.insightIconCircle}>
                    <Ionicons name="people-outline" size={17} color={ACCENT} />
                  </View>
                  <Text style={styles.insightLabel}>{sw ? 'Hadhira' : 'Audience'}</Text>
                  <Text style={styles.insightValue} numberOfLines={1}>
                    {creator.audienceDemographics?.trim() || '18–35 · Tanzania'}
                  </Text>
                </View>

                <View style={styles.insightCard}>
                  <View style={styles.insightIconCircle}>
                    <Ionicons name="pricetags-outline" size={17} color={ACCENT} />
                  </View>
                  <Text style={styles.insightLabel}>{sw ? 'Sekta Kuu' : 'Primary Niche'}</Text>
                  <Text style={styles.insightValue} numberOfLines={1}>
                    {capitalize(creator.categories[0] ?? 'lifestyle')}
                  </Text>
                </View>

                <View style={styles.insightCard}>
                  <View style={styles.insightIconCircle}>
                    <Ionicons name="shield-checkmark-outline" size={17} color={ACCENT} />
                  </View>
                  <Text style={styles.insightLabel}>{sw ? 'Chanzo cha Takwimu' : 'Metrics Source'}</Text>
                  <Text style={styles.insightValue} numberOfLines={1}>
                    {creator.statsSource === 'verified_api'
                      ? sw ? 'Imethibitishwa' : 'Verified API'
                      : sw ? 'Taarifa za Creator' : 'Creator Reported'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>

        {/* Full-screen Portfolio Photo Lightbox */}
        <Modal
          visible={previewMedia !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setPreviewMedia(null)}
        >
          <View style={styles.lightboxBackdrop}>
            <TouchableOpacity
              style={styles.lightboxClose}
              onPress={() => setPreviewMedia(null)}
            >
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            {previewMedia ? (
              <Image
                source={{ uri: previewMedia.mediaUrl || previewMedia.thumbnailUrl }}
                style={styles.lightboxImage}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 44,
  },

  // 1. Cover Banner (Proper 16:9 / 2:1 Editorial Aspect)
  coverContainer: {
    width: '100%',
    height: 204,
    backgroundColor: '#0F172A',
    position: 'relative',
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverArchitecturalFallback: {
    flex: 1,
    backgroundColor: '#1E1B4B',
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    padding: 16,
  },
  coverPatternOrbOne: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(109, 40, 217, 0.34)',
    top: -70,
    right: -40,
  },
  coverPatternOrbTwo: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(30, 64, 175, 0.32)',
    bottom: -60,
    left: -20,
  },
  coverWatermarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.44)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  coverWatermarkText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: 'rgba(255,255,255,0.82)',
  },
  coverTopOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: Platform.OS === 'ios' ? 50 : 18,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  floatingRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  floatingCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  floatingPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // 2. Body & Identity Header
  bodyWrap: {
    paddingHorizontal: 18,
    gap: 20,
  },
  identityTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -44,
  },
  avatarRing: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: '#E2E8F0',
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 42,
  },
  avatarFallback: {
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackText: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
  },
  verifiedBadge: {
    position: 'absolute',
    right: 0,
    bottom: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: ACCENT,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  availabilityWrap: {
    paddingBottom: 4,
  },
  availabilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  availabilityPillBusy: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  availabilityDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  availabilityText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#047857',
  },
  identityMetaBlock: {
    gap: 6,
    marginTop: -6,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  displayName: {
    fontSize: 22,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.4,
  },
  handleLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  handleText: {
    fontSize: 14,
    fontWeight: '600',
    color: SLATE,
  },
  dotSep: {
    fontSize: 14,
    color: '#CBD5E1',
  },
  locationText: {
    fontSize: 13,
    color: MUTED,
  },
  nichePillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 4,
  },
  nichePill: {
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  nichePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: SLATE,
  },

  // Primary Action Row
  primaryActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  invitePrimaryBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ACCENT,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  invitePrimaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  watchSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  watchSecondaryText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: INK,
  },

  // 3. Metrics Card
  metricsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    paddingVertical: 14,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  metricDivider: {
    width: 1,
    height: 28,
    backgroundColor: BORDER,
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: MUTED,
  },
  ratingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },

  // 4. Sections
  sectionBlock: {
    gap: 10,
  },
  sectionHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.2,
  },
  sectionSubheading: {
    fontSize: 12.5,
    color: MUTED,
    marginTop: 2,
  },
  bioText: {
    fontSize: 14,
    lineHeight: 21,
    color: SLATE,
  },
  socialsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  socialPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
  },
  socialPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: INK,
  },

  // 5. Services & Rates Cards
  escrowBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  escrowBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  servicesStack: {
    gap: 12,
    marginTop: 2,
  },
  serviceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    gap: 12,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  serviceCardFeatured: {
    backgroundColor: '#FCFAFF',
    borderColor: '#C4B5FD',
    borderWidth: 1.5,
  },
  serviceTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 13,
  },
  serviceIconTile: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: ACCENT_SOFT,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceIconTileFeatured: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  serviceTitleCol: {
    flex: 1,
    gap: 3,
  },
  serviceBadgePill: {
    alignSelf: 'flex-start',
    backgroundColor: ACCENT_SOFT,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    marginBottom: 2,
  },
  serviceBadgePillFeatured: {
    backgroundColor: ACCENT,
  },
  serviceBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: ACCENT,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  serviceBadgeTextFeatured: {
    color: '#FFFFFF',
  },
  serviceTitleText: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
    lineHeight: 20,
  },
  serviceFormatText: {
    fontSize: 12.5,
    color: MUTED,
    lineHeight: 17,
  },
  servicePriceBox: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingLeft: 4,
  },
  servicePriceCaption: {
    fontSize: 10.5,
    fontWeight: '500',
    color: MUTED,
  },
  servicePriceValue: {
    fontSize: 15.5,
    fontWeight: '800',
    color: INK,
    marginTop: 2,
  },
  serviceDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  serviceBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  deliverablesWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  deliverableChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  deliverableText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: SLATE,
  },
  selectServicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: ACCENT_SOFT,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  selectServiceText: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT,
  },

  // 6. Portfolio
  countChip: {
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  countChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: SLATE,
  },
  portfolioRow: {
    gap: 10,
    paddingVertical: 2,
  },
  portfolioCard: {
    width: 132,
    height: 176,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    position: 'relative',
  },
  portfolioImg: {
    width: '100%',
    height: '100%',
  },
  portfolioKindBadge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  portfolioKindText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyPortfolioBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderRadius: 14,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
  },
  emptyPortfolioText: {
    flex: 1,
    fontSize: 13,
    color: MUTED,
  },

  // 7. Audience & Collaboration Grid
  insightsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  insightCard: {
    width: '48%',
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 14,
    gap: 4,
  },
  insightIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: ACCENT_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  insightLabel: {
    fontSize: 11.5,
    color: MUTED,
    fontWeight: '500',
  },
  insightValue: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
  },

  // Lightbox
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxClose: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 54 : 24,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  lightboxImage: {
    width: '100%',
    height: '80%',
  },
});
