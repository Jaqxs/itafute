import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type {
  CreatorPortfolioItem,
  CreatorProfile,
  CreatorReview,
  CustomerProfile,
  LanguageCode,
} from '@itafute/shared';
import { creatorApi } from '../api/creatorClient';
import { formatTzs } from '../utils/format';
import {
  getFollowedCreatorIds,
  getStableFollowerKey,
  recordCustomerPhoneHint,
  setCreatorFollowedLocal,
} from '../utils/localPersistence';

interface CreatorProfileModalProps {
  visible: boolean;
  creator: CreatorProfile | null;
  customer?: CustomerProfile | null;
  lang?: LanguageCode;
  isFavorite?: boolean;
  onToggleFavorite?: (creatorId: string) => void;
  onInvite?: (creator: CreatorProfile, selectedPriceTzs?: number, serviceTitle?: string) => void;
  onBookingCreated?: () => void;
  onFollowChanged?: () => void;
  onEditCover?: () => void;
  onClose: () => void;
}

const INK = '#111827';
const BODY = '#374151';
const MUTED = '#6B7280';
const LINE = '#EBEBEB';
const SOFT_BG = '#F7F7F7';
const VERIFIED_BLUE = '#1D4ED8';

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(n);
}

function capitalize(word: string): string {
  if (!word) return '';
  return word[0].toUpperCase() + word.slice(1);
}

interface ServiceRowItem {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  titleEn: string;
  titleSw: string;
  subEn: string;
  subSw: string;
  priceTzs: number;
}

export function CreatorProfileModal({
  visible,
  creator,
  customer,
  lang = 'en',
  isFavorite = false,
  onToggleFavorite,
  onInvite,
  onBookingCreated,
  onFollowChanged,
  onEditCover,
  onClose,
}: CreatorProfileModalProps) {
  const sw = lang === 'sw';
  const [bioExpanded, setBioExpanded] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<CreatorPortfolioItem | null>(null);

  // In-app Follow, Written Reviews & Direct Creator Booking state
  const [isFollowing, setIsFollowing] = useState(false);
  const [itafuteFollowersCount, setItafuteFollowersCount] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);

  const [reviews, setReviews] = useState<CreatorReview[]>([]);
  const [reviewsCount, setReviewsCount] = useState(0);
  const [liveRatingAvg, setLiveRatingAvg] = useState(0);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingServiceTitle, setBookingServiceTitle] = useState('');
  const [bookingPriceTzs, setBookingPriceTzs] = useState(0);
  const [bookingName, setBookingName] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingDate, setBookingDate] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  );
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  const followerKey = getStableFollowerKey(customer);

  const creatorId = creator?.id ?? null;

  const loadSocial = useCallback(async () => {
    if (!creatorId) return;
    try {
      const data = await creatorApi.getCreatorSocial(creatorId, followerKey);
      const localFollowed = getFollowedCreatorIds().includes(creatorId);
      setIsFollowing(Boolean(data.isFollowing || localFollowed));
      setItafuteFollowersCount(data.itafuteFollowersCount);
      setReviews(data.reviews);
      setReviewsCount(data.reviewsCount);
      setLiveRatingAvg(data.ratingAvg);
    } catch {
      setIsFollowing(getFollowedCreatorIds().includes(creatorId));
      setItafuteFollowersCount(creator?.itafuteFollowersCount ?? 0);
      setReviewsCount(creator?.reviewsCount ?? 0);
      setLiveRatingAvg(creator?.ratingAvg ?? 0);
    }
  }, [creatorId, followerKey, creator?.itafuteFollowersCount, creator?.reviewsCount, creator?.ratingAvg]);

  useEffect(() => {
    if (visible && creatorId) {
      setReviewFormOpen(false);
      setBookingModalOpen(false);
      setReviewAuthor(customer?.fullName ?? '');
      setBookingName(customer?.fullName ?? '');
      setBookingPhone(customer?.phone ?? '');
      setIsFollowing(getFollowedCreatorIds().includes(creatorId));
      setLiveRatingAvg(creator?.ratingAvg ?? 0);
      setReviewsCount(creator?.reviewsCount ?? 0);
      setItafuteFollowersCount(creator?.itafuteFollowersCount ?? 0);
      void loadSocial();
    }
  }, [visible, creatorId]);

  if (!creator) return null;

  const baseRate = Math.max(10000, creator.startingPriceTzs || 150000);
  const rates = creator.serviceRates ?? {};

  // Dedicated wide cover image first; fallback to a photo in portfolio (never stretch 1:1 avatar)
  const coverUri =
    creator.coverImageUrl?.trim() ||
    creator.portfolio.find((p) => p.kind === 'image' && p.thumbnailUrl)?.thumbnailUrl ||
    '';

  const services: ServiceRowItem[] = [
    {
      key: 'reel',
      icon: 'film-outline',
      titleEn: 'Reel or TikTok Video',
      titleSw: 'Video ya Reel au TikTok',
      subEn: '15–60s vertical video',
      subSw: 'Sekunde 15–60 · Video ya wima',
      priceTzs: rates.reel && rates.reel >= 10000 ? rates.reel : baseRate,
    },
    {
      key: 'story',
      icon: 'layers-outline',
      titleEn: 'Story Set',
      titleSw: 'Seti ya Stories',
      subEn: '3 frames with link & brand tag',
      subSw: 'Vipande 3 pamoja na link',
      priceTzs: rates.story && rates.story >= 5000 ? rates.story : Math.round(baseRate * 0.45),
    },
    {
      key: 'photoshoot',
      icon: 'camera-outline',
      titleEn: 'Feed Photo Post',
      titleSw: 'Picha za Feed',
      subEn: 'Carousel photos with caption',
      subSw: 'Picha bora pamoja na maelezo',
      priceTzs: rates.photoshoot && rates.photoshoot >= 5000 ? rates.photoshoot : Math.round(baseRate * 0.65),
    },
    {
      key: 'package',
      icon: 'briefcase-outline',
      titleEn: 'Full Campaign Package',
      titleSw: 'Kifurushi Kamili cha Kampeni',
      subEn: '1 Reel + 3 Stories + Photo Post',
      subSw: 'Video 1 + Stories 3 + Picha',
      priceTzs: rates.package && rates.package >= 10000 ? rates.package : Math.round(baseRate * 2.2),
    },
  ];

  async function handleToggleFollow() {
    if (!creator || followBusy) return;
    const prevFollowing = isFollowing;
    const prevCount = itafuteFollowersCount;
    const nextFollowing = !prevFollowing;
    const nextCount = Math.max(0, prevCount + (nextFollowing ? 1 : -1));

    // Optimistic UI update + local persistence so the button responds immediately
    setIsFollowing(nextFollowing);
    setItafuteFollowersCount(nextCount);
    setCreatorFollowedLocal(creator.id, nextFollowing);
    onFollowChanged?.();
    setFollowBusy(true);
    try {
      const res = await creatorApi.toggleFollowCreator(creator.id, {
        followerKey,
        followerName: customer?.fullName,
      });
      setIsFollowing(res.following);
      setItafuteFollowersCount(res.itafuteFollowersCount);
      setCreatorFollowedLocal(creator.id, res.following);
      onFollowChanged?.();
    } catch {
      // Keep local follow persistence if backend is temporarily unreachable
    } finally {
      setFollowBusy(false);
    }
  }

  async function handleSubmitReview() {
    if (!creator || !reviewComment.trim()) return;
    setReviewBusy(true);
    try {
      const res = await creatorApi.submitCreatorReview(creator.id, {
        authorId: customer?.id,
        authorName: reviewAuthor.trim() || customer?.fullName || 'ITAFUTE User',
        authorPhone: customer?.phone,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviews((prev) => [res.review, ...prev]);
      setReviewsCount(res.reviewsCount);
      setLiveRatingAvg(res.ratingAvg);
      setReviewComment('');
      setReviewFormOpen(false);
    } catch (err) {
      Alert.alert(sw ? 'Hitilafu' : 'Error', err instanceof Error ? err.message : 'Could not submit review.');
    } finally {
      setReviewBusy(false);
    }
  }

  function openBookSheet(serviceTitle: string, priceTzs: number) {
    setBookingServiceTitle(serviceTitle);
    setBookingPriceTzs(priceTzs);
    setBookingModalOpen(true);
  }

  async function handleSubmitBooking() {
    if (!creator) return;
    if (!bookingName.trim() || bookingPhone.replace(/[^\d]/g, '').length < 9) {
      Alert.alert(
        sw ? 'Taarifa Zinahitajika' : 'Details Required',
        sw ? 'Jaza jina lako na namba sahihi ya simu.' : 'Enter your name and a valid phone number.',
      );
      return;
    }
    setBookingBusy(true);
    try {
      await creatorApi.createCreatorBooking(creator.id, {
        serviceTitle: bookingServiceTitle || (sw ? 'Ushirikiano wa Creator' : 'Creator Booking'),
        agreedPriceTzs: bookingPriceTzs || baseRate,
        customerId: customer?.id,
        customerName: bookingName.trim(),
        customerPhone: bookingPhone.trim(),
        preferredDate: bookingDate.trim(),
        briefNotes: bookingNotes.trim() || undefined,
      });
      recordCustomerPhoneHint(bookingPhone.trim());
      onBookingCreated?.();
      setBookingModalOpen(false);
      setBookingNotes('');
      Alert.alert(
        sw ? 'Miadi Imetumwa!' : 'Booking Sent!',
        sw
          ? `${creator.displayName} amepokea ombi lako la "${bookingServiceTitle}" ndani ya ITAFUTE.`
          : `${creator.displayName} received your "${bookingServiceTitle}" booking inside ITAFUTE.`,
      );
    } catch (err) {
      Alert.alert(sw ? 'Hitilafu' : 'Error', err instanceof Error ? err.message : 'Could not submit booking.');
    } finally {
      setBookingBusy(false);
    }
  }

  function handleOpenPortfolioItem(item: CreatorPortfolioItem) {
    if (item.kind === 'image' || item.thumbnailUrl.startsWith('data:image')) {
      setPreviewMedia(item);
      return;
    }
    Alert.alert(
      sw ? 'Sampuli ya Video' : 'Video Sample',
      item.caption || (sw ? 'Video ya kazi ya creator huyu.' : 'Creator portfolio sample clip.'),
    );
  }

  const socialDetails: Array<{
    key: string;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    value: string;
  }> = [];
  if (creator.instagramUrl) {
    socialDetails.push({ key: 'ig', label: 'Instagram', icon: 'logo-instagram', value: creator.instagramUrl });
  }
  if (creator.tiktokUrl) {
    socialDetails.push({ key: 'tt', label: 'TikTok', icon: 'logo-tiktok', value: creator.tiktokUrl });
  }
  if (creator.youtubeUrl) {
    socialDetails.push({ key: 'yt', label: 'YouTube', icon: 'logo-youtube', value: creator.youtubeUrl });
  }
  if (creator.twitterUrl) {
    socialDetails.push({ key: 'tw', label: 'X', icon: 'logo-twitter', value: creator.twitterUrl });
  }
  if (creator.facebookUrl) {
    socialDetails.push({ key: 'fb', label: 'Facebook', icon: 'logo-facebook', value: creator.facebookUrl });
  }
  if (creator.whatsappNumber) {
    socialDetails.push({ key: 'wa', label: 'WhatsApp', icon: 'call-outline', value: creator.whatsappNumber });
  }

  const isAvailable = creator.availability === 'available';
  const isVerified = creator.verificationStatus === 'verified';
  const categoriesText =
    creator.categories.length > 0
      ? creator.categories.slice(0, 3).map(capitalize).join(', ')
      : 'Lifestyle';
  const audienceAge = creator.audienceDemographics?.trim() || '18–35';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* 1. LARGE, CLEAN COVER IMAGE */}
          <View style={styles.coverWrap}>
            {coverUri ? (
              <Image source={{ uri: coverUri }} style={styles.coverImg} resizeMode="cover" />
            ) : (
              <View style={styles.coverNeutralPlaceholder}>
                <Ionicons name="image-outline" size={26} color="#9CA3AF" />
              </View>
            )}

            {/* Minimalist Airbnb-Style White Circle Controls */}
            <View style={styles.topControls}>
              <TouchableOpacity style={styles.whiteCircleBtn} onPress={onClose} activeOpacity={0.85}>
                <Ionicons name="chevron-back" size={20} color={INK} />
              </TouchableOpacity>

              <View style={styles.topRightRow}>
                {onEditCover ? (
                  <TouchableOpacity style={styles.whitePillBtn} onPress={onEditCover} activeOpacity={0.85}>
                    <Ionicons name="camera-outline" size={15} color={INK} />
                    <Text style={styles.whitePillText}>{sw ? 'Badili Cover' : 'Edit cover'}</Text>
                  </TouchableOpacity>
                ) : null}
                {onToggleFavorite ? (
                  <TouchableOpacity
                    style={styles.whiteCircleBtn}
                    onPress={() => onToggleFavorite(creator.id)}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name={isFavorite ? 'heart' : 'heart-outline'}
                      size={18}
                      color={isFavorite ? '#E11D48' : INK}
                    />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.content}>
            {/* 2. SIMPLE, CLASSIC IDENTITY HEADER */}
            <View style={styles.avatarRow}>
              <View style={styles.avatarFrame}>
                {creator.avatarUrl ? (
                  <Image source={{ uri: creator.avatarUrl }} style={styles.avatarImg} resizeMode="cover" />
                ) : (
                  <View style={[styles.avatarImg, styles.avatarInitials]}>
                    <Text style={styles.avatarInitialsText}>
                      {creator.displayName.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>

              <TouchableOpacity
                style={[styles.followBtn, isFollowing && styles.followBtnActive]}
                onPress={handleToggleFollow}
                disabled={followBusy}
                activeOpacity={0.8}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                {followBusy ? (
                  <ActivityIndicator size="small" color={isFollowing ? INK : '#FFFFFF'} />
                ) : (
                  <Ionicons
                    name={isFollowing ? 'checkmark' : 'add'}
                    size={15}
                    color={isFollowing ? INK : '#FFFFFF'}
                  />
                )}
                <Text style={[styles.followBtnText, isFollowing && styles.followBtnTextActive]}>
                  {isFollowing ? (sw ? 'Unamfuata' : 'Following') : sw ? 'Fuata' : 'Follow'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.titleBlock}>
              <View style={styles.nameLine}>
                <Text style={styles.nameText} numberOfLines={1}>
                  {creator.displayName}
                </Text>
                {isVerified ? (
                  <Ionicons name="checkmark-circle" size={18} color={VERIFIED_BLUE} />
                ) : null}
              </View>

              <Text style={styles.subtitleText}>
                {creator.handle} · {creator.location}, Tanzania
              </Text>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setBioExpanded((prev) => !prev)}
              >
                <Text style={styles.bioText} numberOfLines={bioExpanded ? undefined : 3}>
                  {creator.bio?.trim() ||
                    (sw
                      ? 'Creator wa maudhui Tanzania anayefanya kazi na biashara kupitia ITAFUTE.'
                      : 'Tanzanian content creator working with local brands and businesses.')}
                </Text>
              </TouchableOpacity>
            </View>

            {/* OPEN EDITORIAL STATS ROW (NO HEAVY BOX) */}
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{formatCompactCount(itafuteFollowersCount)}</Text>
                <Text style={styles.statLabel}>ITAFUTE</Text>
              </View>
              <View style={styles.statHairline} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{formatCompactCount(creator.followersCount)}</Text>
                <Text style={styles.statLabel}>{sw ? 'Mitandao' : 'Social'}</Text>
              </View>
              <View style={styles.statHairline} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{(liveRatingAvg || creator.ratingAvg).toFixed(1)} ★</Text>
                <Text style={styles.statLabel}>
                  {reviewsCount > 0 ? `(${reviewsCount})` : sw ? 'Alama' : 'Rating'}
                </Text>
              </View>
              <View style={styles.statHairline} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{creator.completedCampaigns}</Text>
                <Text style={styles.statLabel}>{sw ? 'Kazi' : 'Collabs'}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            {/* 3. SERVICES & RATES — CLEAN MINIMALIST PRICE LIST */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {sw ? 'Huduma na Bei' : 'Services & rates'}
              </Text>

              <View style={styles.servicesList}>
                {services.map((srv, index) => (
                  <TouchableOpacity
                    key={srv.key}
                    activeOpacity={0.7}
                    onPress={() => {
                      const title = sw ? srv.titleSw : srv.titleEn;
                      if (onInvite) onInvite(creator, srv.priceTzs, title);
                      else openBookSheet(title, srv.priceTzs);
                    }}
                    style={[
                      styles.serviceItem,
                      index > 0 && styles.serviceItemDivider,
                    ]}
                  >
                    <View style={styles.serviceIconCircle}>
                      <Ionicons name={srv.icon} size={17} color={INK} />
                    </View>

                    <View style={styles.serviceTextCol}>
                      <Text style={styles.serviceTitle}>
                        {sw ? srv.titleSw : srv.titleEn}
                      </Text>
                      <Text style={styles.serviceSub}>
                        {sw ? srv.subSw : srv.subEn}
                      </Text>
                    </View>

                    <Text style={styles.servicePrice}>{formatTzs(srv.priceTzs)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 4. PORTFOLIO (CLEAN GALLERY WHEN AVAILABLE) */}
            {(creator.portfolio.length > 0 || creator.sampleVideoUrl) ? (
              <>
                <View style={styles.divider} />
                <View style={styles.section}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionTitle}>
                      {sw ? 'Kazi za Sampuli' : 'Portfolio'}
                    </Text>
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
                          {item.kind === 'video' ? (
                            <View style={styles.videoPlayDot}>
                              <Ionicons name="play" size={11} color="#FFFFFF" />
                            </View>
                          ) : null}
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  ) : null}
                </View>
              </>
            ) : null}

            <View style={styles.divider} />

            {/* 5. AUDIENCE & COLLABS — CLEAN EDITORIAL SPECIFICATION LIST */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {sw ? 'Hadhira na Ushirikiano' : 'Audience & collaborations'}
              </Text>

              <View style={styles.factsList}>
                <View style={styles.factRow}>
                  <View style={styles.factLeft}>
                    <Ionicons name="location-outline" size={18} color={MUTED} />
                    <Text style={styles.factLabel}>
                      {sw ? 'Soko kuu la watazamaji' : 'Primary audience'}
                    </Text>
                  </View>
                  <Text style={styles.factValue}>{creator.location}, Tanzania</Text>
                </View>

                <View style={styles.factRow}>
                  <View style={styles.factLeft}>
                    <Ionicons name="people-outline" size={18} color={MUTED} />
                    <Text style={styles.factLabel}>
                      {sw ? 'Rika la watazamaji' : 'Age range'}
                    </Text>
                  </View>
                  <Text style={styles.factValue}>{audienceAge}</Text>
                </View>

                <View style={styles.factRow}>
                  <View style={styles.factLeft}>
                    <Ionicons name="pricetag-outline" size={18} color={MUTED} />
                    <Text style={styles.factLabel}>
                      {sw ? 'Aina ya maudhui' : 'Categories'}
                    </Text>
                  </View>
                  <Text style={styles.factValue} numberOfLines={1}>
                    {categoriesText}
                  </Text>
                </View>

                <View style={styles.factRow}>
                  <View style={styles.factLeft}>
                    <Ionicons name="calendar-outline" size={18} color={MUTED} />
                    <Text style={styles.factLabel}>
                      {sw ? 'Hali ya kupokea kazi' : 'Booking status'}
                    </Text>
                  </View>
                  <View style={styles.availabilityInline}>
                    <View
                      style={[
                        styles.availDot,
                        { backgroundColor: isAvailable ? '#16A34A' : '#D97706' },
                      ]}
                    />
                    <Text style={styles.factValue}>
                      {isAvailable
                        ? sw ? 'Anapatikana' : 'Open for collabs'
                        : sw ? 'Ana kampeni' : 'Currently booked'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* READ-ONLY SOCIAL DETAILS (NO EXTERNAL REDIRECTS) */}
            {socialDetails.length > 0 ? (
              <>
                <View style={styles.divider} />
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    {sw ? 'Taarifa za Mitandao' : 'Social details'}
                  </Text>
                  <View style={styles.factsList}>
                    {socialDetails.map((soc) => (
                      <View key={soc.key} style={styles.factRow}>
                        <View style={styles.factLeft}>
                          <Ionicons name={soc.icon} size={17} color={MUTED} />
                          <Text style={styles.factLabel}>{soc.label}</Text>
                        </View>
                        <Text style={[styles.factValue, { maxWidth: '58%' }]} numberOfLines={1}>
                          {soc.value}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </>
            ) : null}

            {/* WRITTEN REVIEWS BY CUSTOMERS & USERS */}
            <View style={styles.divider} />
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  {sw ? `Maoni (${reviewsCount})` : `Reviews (${reviewsCount})`}
                </Text>
                <TouchableOpacity onPress={() => setReviewFormOpen((v) => !v)} activeOpacity={0.75}>
                  <Text style={styles.linkActionText}>
                    {reviewFormOpen ? (sw ? 'Funga' : 'Cancel') : sw ? '+ Andika maoni' : '+ Write a review'}
                  </Text>
                </TouchableOpacity>
              </View>

              {reviewFormOpen ? (
                <View style={styles.inlineFormCard}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <TouchableOpacity key={star} onPress={() => setReviewRating(star)}>
                        <Ionicons
                          name={star <= reviewRating ? 'star' : 'star-outline'}
                          size={22}
                          color={INK}
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput
                    style={styles.formInput}
                    value={reviewAuthor}
                    onChangeText={setReviewAuthor}
                    placeholder={sw ? 'Jina lako' : 'Your name'}
                    placeholderTextColor="#9CA3AF"
                  />
                  <TextInput
                    style={[styles.formInput, { minHeight: 74, textAlignVertical: 'top', paddingTop: 10 }]}
                    multiline
                    value={reviewComment}
                    onChangeText={setReviewComment}
                    placeholder={sw ? 'Andika maoni yako kuhusu creator huyu...' : 'Share your experience working with this creator...'}
                    placeholderTextColor="#9CA3AF"
                  />
                  <TouchableOpacity
                    style={[styles.primaryCta, { alignSelf: 'flex-end', paddingVertical: 9 }, !reviewComment.trim() && { opacity: 0.4 }]}
                    onPress={handleSubmitReview}
                    disabled={reviewBusy || !reviewComment.trim()}
                  >
                    <Text style={styles.primaryCtaText}>
                      {reviewBusy ? '...' : sw ? 'Tuma maoni' : 'Post review'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {reviews.length === 0 ? (
                <Text style={{ fontSize: 13, color: MUTED }}>
                  {sw
                    ? 'Hakuna maoni bado. Kuwa wa kwanza kuandika maoni.'
                    : 'No written reviews yet. Be the first to review.'}
                </Text>
              ) : (
                reviews.map((rev) => (
                  <View key={rev.id} style={styles.reviewRow}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={styles.reviewAuthor}>{rev.authorName}</Text>
                      <Text style={{ fontSize: 12, color: MUTED }}>
                        {'★'.repeat(rev.rating)} · {rev.createdAt.slice(0, 10)}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 13.5, color: BODY, lineHeight: 19 }}>
                      {rev.comment}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </View>
        </ScrollView>

        {/* 6. MINIMALIST AIRBNB-STYLE BOTTOM BAR */}
        <View style={styles.bottomBar}>
          <View>
            <Text style={styles.bottomPrice}>{formatTzs(baseRate)}</Text>
            <Text style={styles.bottomSub}>{sw ? 'bei ya kuanzia' : 'starting rate'}</Text>
          </View>

          {onInvite ? (
            <TouchableOpacity
              style={styles.primaryCta}
              onPress={() => onInvite(creator, baseRate)}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryCtaText}>
                {sw ? 'Mwalike Kampeni' : 'Invite to campaign'}
              </Text>
            </TouchableOpacity>
          ) : onEditCover ? (
            <TouchableOpacity
              style={styles.primaryCta}
              onPress={onEditCover}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryCtaText}>
                {sw ? 'Badili Cover' : 'Edit cover photo'}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.primaryCta}
              onPress={() =>
                openBookSheet(
                  sw ? 'Huduma ya Creator' : 'Creator Booking',
                  baseRate,
                )
              }
              activeOpacity={0.85}
            >
              <Text style={styles.primaryCtaText}>
                {sw ? 'Weka Miadi Sasa' : 'Book creator'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Direct In-App Creator Booking Modal */}
        <Modal
          visible={bookingModalOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setBookingModalOpen(false)}
        >
          <View style={styles.bookingBackdrop}>
            <View style={styles.bookingSheet}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  {sw ? 'Weka Miadi na Creator' : 'Book Creator'}
                </Text>
                <TouchableOpacity onPress={() => setBookingModalOpen(false)}>
                  <Ionicons name="close" size={22} color={INK} />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 13, color: MUTED }}>
                {creator.displayName} · {bookingServiceTitle} · {formatTzs(bookingPriceTzs || baseRate)}
              </Text>
              <TextInput
                style={styles.formInput}
                value={bookingName}
                onChangeText={setBookingName}
                placeholder={sw ? 'Jina lako kamili *' : 'Your full name *'}
                placeholderTextColor="#9CA3AF"
              />
              <TextInput
                style={styles.formInput}
                value={bookingPhone}
                onChangeText={setBookingPhone}
                placeholder={sw ? 'Namba ya simu *' : 'Phone number *'}
                placeholderTextColor="#9CA3AF"
                keyboardType="phone-pad"
              />
              <TextInput
                style={styles.formInput}
                value={bookingDate}
                onChangeText={setBookingDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#9CA3AF"
              />
              <TextInput
                style={[styles.formInput, { minHeight: 72, textAlignVertical: 'top', paddingTop: 10 }]}
                multiline
                value={bookingNotes}
                onChangeText={setBookingNotes}
                placeholder={sw ? 'Eleza kifupi unachohitaji...' : 'Brief details about your promotion or event...'}
                placeholderTextColor="#9CA3AF"
              />
              <TouchableOpacity
                style={[styles.primaryCta, { alignItems: 'center', marginTop: 4 }]}
                onPress={handleSubmitBooking}
                disabled={bookingBusy}
              >
                {bookingBusy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryCtaText}>
                    {sw ? 'Thibitisha Miadi' : 'Confirm booking request'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Fullscreen Image Lightbox */}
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
    paddingBottom: 28,
  },

  // 1. Large Edge-to-Edge Cover Photo
  coverWrap: {
    width: '100%',
    height: 315,
    backgroundColor: '#F3F4F6',
    position: 'relative',
  },
  coverImg: {
    width: '100%',
    height: '100%',
  },
  coverNeutralPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },
  topControls: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: Platform.OS === 'ios' ? 50 : 18,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  whiteCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  whitePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  whitePillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: INK,
  },

  // 2. Content Canvas
  content: {
    paddingHorizontal: 20,
    zIndex: 5,
    elevation: 5,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -42,
    marginBottom: 12,
    zIndex: 10,
    elevation: 10,
  },
  avatarFrame: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitialsText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  socialCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 2,
  },
  socialBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  titleBlock: {
    gap: 4,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nameText: {
    fontSize: 23,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  subtitleText: {
    fontSize: 13.5,
    color: MUTED,
  },
  bioText: {
    fontSize: 14,
    lineHeight: 21,
    color: BODY,
    marginTop: 6,
  },

  // Open Airbnb-Style Stats Row
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 18,
    marginTop: 6,
  },
  statItem: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 2,
  },
  statHairline: {
    width: 1,
    height: 26,
    backgroundColor: LINE,
    marginRight: 14,
  },
  statValue: {
    fontSize: 16,
    fontWeight: '700',
    color: INK,
  },
  statLabel: {
    fontSize: 11.5,
    color: MUTED,
  },

  divider: {
    height: 1,
    backgroundColor: LINE,
  },

  // Sections
  section: {
    paddingVertical: 20,
    gap: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.25,
  },
  linkActionText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: INK,
    textDecorationLine: 'underline',
  },

  // 3. Minimalist Services & Rates List
  servicesList: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  serviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  serviceItemDivider: {
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  serviceIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: SOFT_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceTextCol: {
    flex: 1,
    gap: 1,
  },
  serviceTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: INK,
  },
  serviceSub: {
    fontSize: 12,
    color: MUTED,
  },
  servicePrice: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
  },

  // 4. Portfolio Gallery
  portfolioRow: {
    gap: 10,
  },
  portfolioCard: {
    width: 122,
    height: 160,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: SOFT_BG,
    position: 'relative',
  },
  portfolioImg: {
    width: '100%',
    height: '100%',
  },
  videoPlayDot: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(17, 24, 39, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 5. Clean Editorial Specification List (Audience & Collaborations)
  factsList: {
    gap: 14,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  factLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  factLabel: {
    fontSize: 14,
    color: MUTED,
  },
  factValue: {
    fontSize: 14,
    fontWeight: '600',
    color: INK,
    flexShrink: 1,
    textAlign: 'right',
  },
  availabilityInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  availDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },

  // 6. Minimalist Bottom Bar
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  bottomPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: INK,
  },
  bottomSub: {
    fontSize: 12,
    color: MUTED,
  },
  primaryCta: {
    backgroundColor: INK,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 10,
  },
  primaryCtaText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  secondaryCta: {
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  secondaryCtaText: {
    fontSize: 14,
    fontWeight: '600',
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
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: INK,
    borderWidth: 1,
    borderColor: INK,
  },
  followBtnActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D1D5DB',
  },
  followBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  followBtnTextActive: {
    color: INK,
  },
  inlineFormCard: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: SOFT_BG,
    gap: 9,
  },
  formInput: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    fontSize: 14,
    color: INK,
  },
  reviewRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 4,
  },
  reviewAuthor: {
    fontSize: 13.5,
    fontWeight: '600',
    color: INK,
  },
  bookingBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'flex-end',
  },
  bookingSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    gap: 10,
  },
});
