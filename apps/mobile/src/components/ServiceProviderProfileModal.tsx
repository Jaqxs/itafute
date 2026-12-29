import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type {
  CustomerProfile,
  LanguageCode,
  ProductListing,
  ProviderReview,
  SellerProfile,
  ServiceMainCategory,
  ServiceProfession,
} from '@itafute/shared';
import { itafuteApi, type ListingWithSeller } from '../api/client';
import { formatTzs } from '../utils/format';
import {
  getFollowedShopIds,
  getStableFollowerKey,
  setShopFollowedLocal,
} from '../utils/localPersistence';

interface ServiceProviderProfileModalProps {
  visible: boolean;
  sellerId: string | null;
  customer?: CustomerProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onBookService: (offer: ListingWithSeller) => void;
}

const NAVY = '#0B1F45';
const ORANGE = '#D24400';
const ORANGE_SOFT = '#FFF4EE';
const PEACH = '#FAF0E8';
const MUTED = '#64748B';
const LINE = '#E5E7EB';

export function ServiceProviderProfileModal({
  visible,
  sellerId,
  customer,
  lang,
  onClose,
  onBookService,
}: ServiceProviderProfileModalProps) {
  const sw = lang === 'sw';
  const [loading, setLoading] = useState(false);
  const [seller, setSeller] = useState<SellerProfile | null>(null);
  const [mainCategories, setMainCategories] = useState<ServiceMainCategory[]>([]);
  const [professions, setProfessions] = useState<ServiceProfession[]>([]);
  const [listings, setListings] = useState<ProductListing[]>([]);
  const [reviews, setReviews] = useState<ProviderReview[]>([]);
  const [requiresHealthcareVerification, setRequiresHealthcareVerification] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewName, setReviewName] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const followerKey = getStableFollowerKey(customer);

  const loadProfile = useCallback(async () => {
    if (!sellerId) return;
    setLoading(true);
    try {
      const data = await itafuteApi.getProviderProfile(sellerId);
      setSeller(data.seller);
      setMainCategories(data.mainCategories);
      setProfessions(data.professions);
      setListings(data.listings);
      setReviews(data.reviews);
      setRequiresHealthcareVerification(data.requiresHealthcareVerification);
      setIsFollowing(getFollowedShopIds().includes(sellerId));
    } catch {
      setSeller(null);
    } finally {
      setLoading(false);
    }
  }, [sellerId]);

  useEffect(() => {
    if (visible && sellerId) {
      setReviewOpen(false);
      setReportOpen(false);
      setReviewName(customer?.fullName ?? '');
      setIsFollowing(getFollowedShopIds().includes(sellerId));
      void loadProfile();
    }
  }, [visible, sellerId, customer?.fullName, loadProfile]);

  async function handleToggleFollow() {
    if (!seller || followBusy) return;
    const next = !isFollowing;
    setIsFollowing(next);
    setShopFollowedLocal(seller.id, next);
    setFollowBusy(true);
    try {
      const res = await itafuteApi.toggleFollowShop(seller.id, {
        followerKey,
        followerName: customer?.fullName,
      });
      setIsFollowing(res.following);
      setShopFollowedLocal(seller.id, res.following);
    } catch {
      // Keep local follow persistence
    } finally {
      setFollowBusy(false);
    }
  }

  function handleBook(listing?: ProductListing) {
    if (!seller) return;
    const targetListing: ProductListing = listing ?? listings[0] ?? {
      id: `lst-prof-${seller.id}`,
      sellerId: seller.id,
      categoryId: mainCategories[0]?.id ?? 'cat-other',
      vertical: 'service',
      title: `${seller.shopName} — ${professions.map((p) => (sw ? p.nameSw : p.nameEn)).join(' · ') || (sw ? 'Huduma' : 'Service')}`,
      description: seller.bio ?? '',
      basePriceTzs: seller.startingPriceTzs ?? 0,
      pricingModel: 'starting_from',
      serviceLocationMode: seller.workLocationType === 'fixed_location' ? 'in_studio' : 'mobile_home',
      status: 'active',
      source: 'manual',
      colors: [],
      sizes: [],
      stockQty: 1,
      imageUrls: seller.portfolioImageUrls?.length ? seller.portfolioImageUrls : seller.avatarUrl ? [seller.avatarUrl] : [],
      deliveryFeeTzs: 0,
    };
    onClose();
    onBookService({ listing: targetListing, seller });
  }

  async function handleSubmitReview() {
    if (!seller || !reviewComment.trim()) return;
    setReviewSubmitting(true);
    try {
      const res = await itafuteApi.submitProviderReview(seller.id, {
        customerName: reviewName.trim() || customer?.fullName || 'ITAFUTE Customer',
        customerPhone: customer?.phone,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviews((prev) => [res.review, ...prev]);
      setSeller((prev) =>
        prev ? { ...prev, ratingAvg: res.ratingAvg, reviewsCount: res.reviewsCount } : prev,
      );
      setReviewComment('');
      setReviewOpen(false);
    } catch (err) {
      Alert.alert(sw ? 'Hitilafu' : 'Error', err instanceof Error ? err.message : 'Could not save review.');
    } finally {
      setReviewSubmitting(false);
    }
  }

  async function handleSubmitReport() {
    if (!seller || !reportReason.trim()) return;
    setReportSubmitting(true);
    try {
      await itafuteApi.reportProvider(seller.id, {
        reporterPhone: customer?.phone,
        reason: reportReason.trim(),
      });
      setReportReason('');
      setReportOpen(false);
      Alert.alert(
        sw ? 'Taarifa Imepokelewa' : 'Report Submitted',
        sw
          ? 'Timu ya ITAFUTE itakagua akaunti hii hivi karibuni.'
          : 'The ITAFUTE team will review this listing shortly.',
      );
    } catch (err) {
      Alert.alert(sw ? 'Hitilafu' : 'Error', err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setReportSubmitting(false);
    }
  }

  const workModeLabel =
    seller?.workLocationType === 'fixed_location'
      ? sw ? 'Ofisini / Studio' : 'In-shop / Studio'
      : seller?.workLocationType === 'travels_to_customer'
        ? sw ? 'Huduma mahali alipo mteja' : 'On-site / Home delivery'
        : seller?.workLocationType === 'by_appointment'
          ? sw ? 'Kwa Miadi (Appointment)' : 'By Appointment'
          : seller?.workLocationType === 'project_based'
            ? sw ? 'Kwa Mradi / Mkataba' : 'Project-Based / Contract'
            : seller?.workLocationType === 'online_remote'
              ? sw ? 'Mtandaoni / Kwa Simu' : 'Online / Remote'
              : sw ? 'Ofisini & huduma nyumbani' : 'Studio & on-site delivery';

  const initials = (seller?.shopName ?? 'P').slice(0, 2).toUpperCase();
  const locationText = [seller?.ward, seller?.districtName, seller?.region || seller?.district]
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .join(', ');

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        {/* Minimalist White Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconCircle} activeOpacity={0.75}>
            <Ionicons name="chevron-back" size={20} color={NAVY} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {sw ? 'Wasifu wa Mtaalamu' : 'Provider Profile'}
          </Text>
          <TouchableOpacity
            onPress={() => setReportOpen((v) => !v)}
            style={styles.iconCircle}
            activeOpacity={0.75}
          >
            <Ionicons name="flag-outline" size={17} color={MUTED} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="small" color={ORANGE} />
          </View>
        ) : !seller ? (
          <View style={styles.centered}>
            <Text style={styles.mutedText}>
              {sw ? 'Taarifa hazikupatikana.' : 'Provider profile not found.'}
            </Text>
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {/* Identity Hero */}
              <View style={styles.heroRow}>
                {seller.avatarUrl ? (
                  <Image source={{ uri: seller.avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitials}>{initials}</Text>
                  </View>
                )}
                <View style={styles.heroInfo}>
                  <View style={styles.nameRow}>
                    <Text style={styles.providerName}>{seller.shopName}</Text>
                    {seller.verificationStatus === 'verified' ? (
                      <Ionicons name="checkmark-circle" size={18} color={ORANGE} />
                    ) : null}
                  </View>
                  <Text style={styles.categoryLine} numberOfLines={2}>
                    {mainCategories.map((c) => (sw ? c.nameSw : c.nameEn)).join(' · ') ||
                      (sw ? 'Mtoa Huduma' : 'Service Provider')}
                  </Text>
                  <View style={styles.metaLine}>
                    <Ionicons name="star" size={13} color={ORANGE} />
                    <Text style={styles.metaStrong}>
                      {seller.ratingAvg > 0 ? seller.ratingAvg.toFixed(1) : sw ? 'Mpya' : 'New'}
                    </Text>
                    <Text style={styles.metaMuted}>
                      ({reviews.length} {reviews.length === 1 ? (sw ? 'maoni' : 'review') : sw ? 'maoni' : 'reviews'})
                    </Text>
                    {locationText ? (
                      <>
                        <Text style={styles.metaMuted}>·</Text>
                        <Text style={styles.metaMuted} numberOfLines={1}>
                          {seller.ward || seller.districtName || seller.district}
                        </Text>
                      </>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* Status & Follow Bar */}
              <View style={styles.statusFollowBar}>
                <View
                  style={[
                    styles.statusPill,
                    seller.availabilityStatus === 'busy' ? styles.statusPillBusy : styles.statusPillAvail,
                  ]}
                >
                  <View
                    style={[
                      styles.availDot,
                      { backgroundColor: seller.availabilityStatus === 'busy' ? '#D97706' : '#059669' },
                    ]}
                  />
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: seller.availabilityStatus === 'busy' ? '#92400E' : '#065F46' },
                    ]}
                  >
                    {seller.availabilityStatus === 'busy'
                      ? sw ? 'Yuko bize sasa' : 'Currently busy'
                      : sw ? 'Anapatikana sasa' : 'Available now'}
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={handleToggleFollow}
                  disabled={followBusy}
                  style={[styles.followBtn, isFollowing && styles.followBtnActive]}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={isFollowing ? 'checkmark-circle' : 'person-add-outline'}
                    size={15}
                    color={isFollowing ? '#065F46' : '#FFFFFF'}
                  />
                  <Text style={[styles.followBtnText, isFollowing && styles.followBtnTextActive]}>
                    {isFollowing ? (sw ? 'Unamfuata' : 'Following') : sw ? 'Fuata' : 'Follow'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Regulated Healthcare Credential Notice */}
              {requiresHealthcareVerification ? (
                <View
                  style={[
                    styles.credentialBox,
                    seller.credentialVerified ? styles.credentialVerified : styles.credentialPending,
                  ]}
                >
                  <Ionicons
                    name={seller.credentialVerified ? 'shield-checkmark-outline' : 'alert-circle-outline'}
                    size={17}
                    color={seller.credentialVerified ? '#065F46' : '#92400E'}
                  />
                  <Text
                    style={[
                      styles.credentialText,
                      { color: seller.credentialVerified ? '#065F46' : '#92400E' },
                    ]}
                  >
                    {seller.credentialVerified
                      ? sw
                        ? 'Leseni ya kitaaluma imethibitishwa na timu ya ITAFUTE.'
                        : 'Healthcare registration verified by ITAFUTE.'
                      : sw
                        ? 'Uthibitisho wa leseni unaendelea. Thibitisha sifa kabla ya huduma.'
                        : 'Credential review in progress. Verify credentials before treatment.'}
                  </Text>
                </View>
              ) : null}

              {/* Inline Report Form */}
              {reportOpen ? (
                <View style={styles.inlineCard}>
                  <Text style={styles.inlineCardTitle}>
                    {sw ? 'Ripoti Mtoa Huduma' : 'Report this provider'}
                  </Text>
                  <TextInput
                    style={styles.textArea}
                    multiline
                    value={reportReason}
                    onChangeText={setReportReason}
                    placeholder={sw ? 'Eleza tatizo...' : 'Describe the issue...'}
                    placeholderTextColor="#9CA3AF"
                  />
                  <View style={styles.inlineActions}>
                    <TouchableOpacity onPress={() => setReportOpen(false)} style={styles.ghostBtn}>
                      <Text style={styles.ghostBtnText}>{sw ? 'Ghairi' : 'Cancel'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleSubmitReport}
                      disabled={reportSubmitting || !reportReason.trim()}
                      style={[styles.orangeSmallBtn, !reportReason.trim() && { opacity: 0.4 }]}
                    >
                      <Text style={styles.orangeSmallBtnText}>
                        {reportSubmitting ? '...' : sw ? 'Tuma' : 'Submit'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {/* About & Quick Facts */}
              <View style={styles.divider} />
              <View style={styles.section}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>{sw ? 'Kuhusu Mtoa Huduma' : 'About'}</Text>
                  {seller.yearsExperience ? (
                    <View style={styles.expBadge}>
                      <Ionicons name="ribbon-outline" size={12} color={NAVY} />
                      <Text style={styles.expBadgeText}>
                        {seller.yearsExperience}+ {sw ? 'miaka' : 'yrs exp'}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.bodyText}>
                  {seller.bio?.trim() ||
                    (sw
                      ? 'Mtoa huduma aliyesajiliwa ITAFUTE. Wasiliana moja kwa moja kwa bei au miadi.'
                      : 'Registered service provider on ITAFUTE. Contact directly for a quote or appointment.')}
                </Text>

                <View style={styles.factCard}>
                  <View style={styles.factRow}>
                    <View style={styles.factIconBox}>
                      <Ionicons name="location-outline" size={15} color={ORANGE} />
                    </View>
                    <Text style={styles.factLabel}>{sw ? 'Eneo' : 'Location'}</Text>
                    <Text style={styles.factValue} numberOfLines={1}>{locationText || 'Tanzania'}</Text>
                  </View>

                  <View style={styles.factRowDivider} />
                  <View style={styles.factRow}>
                    <View style={styles.factIconBox}>
                      <Ionicons name="navigate-outline" size={15} color={ORANGE} />
                    </View>
                    <Text style={styles.factLabel}>{sw ? 'Utoaji' : 'Delivery'}</Text>
                    <Text style={styles.factValue} numberOfLines={1}>{workModeLabel}</Text>
                  </View>

                  {seller.availabilityHours ? (
                    <>
                      <View style={styles.factRowDivider} />
                      <View style={styles.factRow}>
                        <View style={styles.factIconBox}>
                          <Ionicons name="time-outline" size={15} color={ORANGE} />
                        </View>
                        <Text style={styles.factLabel}>{sw ? 'Saa' : 'Hours'}</Text>
                        <Text style={styles.factValue} numberOfLines={1}>{seller.availabilityHours}</Text>
                      </View>
                    </>
                  ) : null}

                  {seller.startingPriceTzs && seller.startingPriceTzs > 0 ? (
                    <>
                      <View style={styles.factRowDivider} />
                      <View style={styles.factRow}>
                        <View style={styles.factIconBox}>
                          <Ionicons name="pricetag-outline" size={15} color={ORANGE} />
                        </View>
                        <Text style={styles.factLabel}>{sw ? 'Kuanzia' : 'From'}</Text>
                        <Text style={styles.factValue}>{formatTzs(seller.startingPriceTzs)}</Text>
                      </View>
                    </>
                  ) : null}

                  {(seller.phone || seller.whatsappNumber) ? (
                    <>
                      <View style={styles.factRowDivider} />
                      <View style={styles.factRow}>
                        <View style={styles.factIconBox}>
                          <Ionicons name="call-outline" size={15} color={ORANGE} />
                        </View>
                        <Text style={styles.factLabel}>{sw ? 'Simu' : 'Phone'}</Text>
                        <Text style={styles.factValue}>{seller.whatsappNumber || seller.phone}</Text>
                      </View>
                    </>
                  ) : null}
                </View>
              </View>

              {/* Professions & Additional Services */}
              <View style={styles.divider} />
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {sw ? 'Huduma Anazotoa' : 'Services Offered'}
                </Text>
                <View style={styles.chipWrap}>
                  {professions.map((p) => (
                    <View key={p.id} style={styles.chip}>
                      <Ionicons name="checkmark-circle" size={14} color={ORANGE} />
                      <Text style={styles.chipText}>{sw ? p.nameSw : p.nameEn}</Text>
                    </View>
                  ))}
                  {(seller.additionalServices ?? []).map((svc, idx) => (
                    <View key={`${svc}-${idx}`} style={[styles.chip, styles.chipSubtle]}>
                      <Text style={styles.chipText}>{svc}</Text>
                    </View>
                  ))}
                </View>

                {seller.areasCovered?.length ? (
                  <View style={{ marginTop: 10, gap: 8 }}>
                    <Text style={styles.subLabel}>
                      {sw ? 'Maeneo Anayohudumia' : 'Areas Covered'}
                    </Text>
                    <View style={styles.chipWrap}>
                      {seller.areasCovered.map((area, idx) => (
                        <View key={`${area}-${idx}`} style={styles.areaPill}>
                          <Ionicons name="location-sharp" size={12} color={ORANGE} />
                          <Text style={styles.areaPillText}>{area}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Notable Clients */}
              {seller.notableClients?.length ? (
                <>
                  <View style={styles.divider} />
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>
                      {sw ? 'Wateja & Miradi Maarufu' : 'Notable Clients & Projects'}
                    </Text>
                    <View style={styles.chipWrap}>
                      {seller.notableClients.map((client, idx) => (
                        <View key={`${client}-${idx}`} style={styles.clientChip}>
                          <Ionicons name="business-outline" size={13} color={NAVY} />
                          <Text style={styles.clientChipText}>{client}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </>
              ) : null}

              {/* Portfolio Photos */}
              {seller.portfolioImageUrls?.length ? (
                <>
                  <View style={styles.divider} />
                  <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.sectionTitle}>{sw ? 'Kazi zilizopita' : 'Portfolio & Work'}</Text>
                      <Text style={styles.pkgCount}>
                        {seller.portfolioImageUrls.length}{' '}
                        {seller.portfolioImageUrls.length === 1 ? (sw ? 'picha' : 'photo') : sw ? 'picha' : 'photos'}
                      </Text>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                      {seller.portfolioImageUrls.map((uri, i) => (
                        <Image key={`${uri}-${i}`} source={{ uri }} style={styles.portfolioImg} resizeMode="cover" />
                      ))}
                    </ScrollView>
                  </View>
                </>
              ) : null}

              {/* Bookable Services List */}
              {listings.length > 0 ? (
                <>
                  <View style={styles.divider} />
                  <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.sectionTitle}>{sw ? 'Vifurushi & Bei' : 'Packages & Rates'}</Text>
                      <Text style={styles.pkgCount}>
                        {listings.length} {listings.length === 1 ? (sw ? 'huduma' : 'package') : sw ? 'huduma' : 'packages'}
                      </Text>
                    </View>
                    <View style={styles.pkgList}>
                      {listings.map((lst) => {
                        const modeText =
                          lst.serviceLocationMode === 'mobile_home'
                            ? sw ? 'Nyumbani / Eneo Lako' : 'On-site delivery'
                            : lst.serviceLocationMode === 'by_appointment'
                              ? sw ? 'Kwa Miadi' : 'By Appointment'
                              : lst.serviceLocationMode === 'project_based'
                                ? sw ? 'Kwa Mradi' : 'Project-Based'
                                : lst.serviceLocationMode === 'online'
                                  ? sw ? 'Mtandaoni' : 'Online'
                                  : sw ? 'Ofisini / Studio' : 'In-studio';
                        return (
                          <View key={lst.id} style={styles.pkgCard}>
                            <View style={styles.pkgTopRow}>
                              {lst.imageUrls?.[0] ? (
                                <Image source={{ uri: lst.imageUrls[0] }} style={styles.pkgThumb} resizeMode="cover" />
                              ) : (
                                <View style={[styles.pkgThumb, styles.pkgThumbFallback]}>
                                  <Ionicons name="briefcase-outline" size={20} color={ORANGE} />
                                </View>
                              )}
                              <View style={{ flex: 1, gap: 4 }}>
                                <Text style={styles.pkgTitle} numberOfLines={2}>
                                  {lst.title}
                                </Text>
                                <View style={styles.pkgMetaRow}>
                                  <View style={styles.pkgMetaPill}>
                                    <Ionicons name="location-outline" size={11} color={ORANGE} />
                                    <Text style={styles.pkgMetaText}>{modeText}</Text>
                                  </View>
                                  {lst.serviceDuration ? (
                                    <View style={styles.pkgMetaPill}>
                                      <Ionicons name="time-outline" size={11} color={NAVY} />
                                      <Text style={styles.pkgMetaText}>{lst.serviceDuration}</Text>
                                    </View>
                                  ) : null}
                                </View>
                              </View>
                            </View>

                            {lst.description ? (
                              <Text style={styles.pkgDesc} numberOfLines={2}>
                                {lst.description}
                              </Text>
                            ) : null}

                            <View style={styles.pkgFooterRow}>
                              <View>
                                <Text style={styles.pkgRateLabel}>
                                  {lst.basePriceTzs > 0
                                    ? lst.pricingModel === 'hourly'
                                      ? sw ? 'Kwa saa' : 'Hourly rate'
                                      : lst.pricingModel === 'daily'
                                        ? sw ? 'Kwa siku' : 'Daily rate'
                                        : sw ? 'Bei ya huduma' : 'Service rate'
                                    : sw ? 'Makadirio' : 'Custom quote'}
                                </Text>
                                <Text style={styles.pkgPrice}>
                                  {lst.basePriceTzs > 0
                                    ? formatTzs(lst.basePriceTzs)
                                    : sw ? 'Omba Bei' : 'Request Quote'}
                                </Text>
                              </View>

                              <TouchableOpacity
                                style={styles.pkgBookBtn}
                                onPress={() => handleBook(lst)}
                                activeOpacity={0.85}
                              >
                                <Ionicons name="calendar-outline" size={14} color="#FFFFFF" />
                                <Text style={styles.pkgBookBtnText}>
                                  {sw ? 'Weka Miadi' : 'Book Now'}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </>
              ) : null}

              {/* Reviews */}
              <View style={styles.divider} />
              <View style={styles.section}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>
                    {sw ? `Maoni (${reviews.length})` : `Reviews (${reviews.length})`}
                  </Text>
                  <TouchableOpacity
                    style={[styles.writeReviewBtn, reviewOpen && styles.writeReviewBtnActive]}
                    onPress={() => setReviewOpen((v) => !v)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={reviewOpen ? 'close-outline' : 'create-outline'}
                      size={14}
                      color={reviewOpen ? '#FFFFFF' : ORANGE}
                    />
                    <Text style={[styles.writeReviewBtnText, reviewOpen && styles.writeReviewBtnTextActive]}>
                      {reviewOpen ? (sw ? 'Funga' : 'Close') : sw ? 'Andika Maoni' : 'Write a Review'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {reviewOpen ? (
                  <View style={styles.inlineCard}>
                    <View style={styles.starsRow}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <TouchableOpacity key={star} onPress={() => setReviewRating(star)}>
                          <Ionicons
                            name={star <= reviewRating ? 'star' : 'star-outline'}
                            size={24}
                            color={ORANGE}
                          />
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      style={styles.input}
                      value={reviewName}
                      onChangeText={setReviewName}
                      placeholder={sw ? 'Jina lako' : 'Your name'}
                      placeholderTextColor="#9CA3AF"
                    />
                    <TextInput
                      style={styles.textArea}
                      multiline
                      value={reviewComment}
                      onChangeText={setReviewComment}
                      placeholder={sw ? 'Huduma ilikuwaje?' : 'Share your experience...'}
                      placeholderTextColor="#9CA3AF"
                    />
                    <TouchableOpacity
                      style={[styles.orangeSmallBtn, { alignSelf: 'flex-end' }, !reviewComment.trim() && { opacity: 0.4 }]}
                      onPress={handleSubmitReview}
                      disabled={reviewSubmitting || !reviewComment.trim()}
                    >
                      <Text style={styles.orangeSmallBtnText}>
                        {reviewSubmitting ? '...' : sw ? 'Tuma Maoni' : 'Post Review'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {reviews.length === 0 ? (
                  <Text style={styles.mutedText}>
                    {sw ? 'Hakuna maoni bado. Kuwa wa kwanza kutoa maoni.' : 'No reviews yet. Be the first to review.'}
                  </Text>
                ) : (
                  reviews.map((rev) => (
                    <View key={rev.id} style={styles.reviewItem}>
                      <View style={styles.reviewTop}>
                        <Text style={styles.reviewAuthor}>{rev.customerName}</Text>
                        <Text style={styles.reviewMeta}>
                          {'★'.repeat(rev.rating)} · {rev.createdAt.slice(0, 10)}
                        </Text>
                      </View>
                      <Text style={styles.bodyText}>{rev.comment}</Text>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>

            {/* Fixed Bottom Action Bar — In-App Direct Booking */}
            <View style={styles.bottomBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.bottomPrice}>
                  {seller.startingPriceTzs && seller.startingPriceTzs > 0
                    ? formatTzs(seller.startingPriceTzs)
                    : sw ? 'Makadirio Maalum' : 'Custom Quote'}
                </Text>
                <Text style={styles.bottomSub}>
                  {sw ? 'Miadi ya moja kwa moja ndani ya ITAFUTE' : 'Instant booking on ITAFUTE'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.bookCtaBtn}
                onPress={() => handleBook()}
                activeOpacity={0.85}
              >
                <Ionicons name="calendar-outline" size={16} color="#FFFFFF" />
                <Text style={styles.bookCtaText}>
                  {seller.startingPriceTzs && seller.startingPriceTzs > 0
                    ? sw ? 'Weka Miadi Sasa' : 'Book Now'
                    : sw ? 'Omba Miadi' : 'Request Booking'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    height: 54,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PEACH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: NAVY,
  },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 20, paddingBottom: 32 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: PEACH },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontSize: 22, fontWeight: '700', color: '#FFFFFF' },
  heroInfo: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  providerName: { fontSize: 20, fontWeight: '700', color: NAVY, letterSpacing: -0.3 },
  categoryLine: { fontSize: 13.5, color: MUTED },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  metaStrong: { fontSize: 13, fontWeight: '600', color: NAVY },
  metaMuted: { fontSize: 13, color: MUTED },
  availDot: { width: 7, height: 7, borderRadius: 3.5 },
  statusFollowBar: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#FAF7F5',
    borderWidth: 1,
    borderColor: LINE,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusPillAvail: { backgroundColor: '#ECFDF5' },
  statusPillBusy: { backgroundColor: '#FFFBEB' },
  statusPillText: { fontSize: 12.5, fontWeight: '600' },
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: ORANGE,
    borderWidth: 1,
    borderColor: ORANGE,
  },
  followBtnActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  followBtnText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  followBtnTextActive: { color: '#065F46' },
  credentialBox: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  credentialVerified: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  credentialPending: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  credentialText: { flex: 1, fontSize: 12.5, fontWeight: '500', lineHeight: 17 },
  divider: { height: 1, backgroundColor: '#F1F5F9', marginVertical: 18 },
  section: { gap: 10 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: NAVY },
  subLabel: { fontSize: 13, fontWeight: '600', color: NAVY },
  bodyText: { fontSize: 14, color: '#334155', lineHeight: 20 },
  mutedText: { fontSize: 13.5, color: MUTED, lineHeight: 19 },
  expBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: PEACH,
  },
  expBadgeText: { fontSize: 11.5, fontWeight: '600', color: NAVY },
  factCard: {
    marginTop: 4,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  factRowDivider: { height: 1, backgroundColor: '#F1F5F9' },
  factIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: ORANGE_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  factLabel: { fontSize: 12.5, fontWeight: '500', color: MUTED, width: 68 },
  factValue: { flex: 1, fontSize: 13, fontWeight: '600', color: NAVY, textAlign: 'right' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FCD9C5',
    backgroundColor: ORANGE_SOFT,
  },
  chipSubtle: { backgroundColor: PEACH, borderColor: PEACH },
  chipText: { fontSize: 12.5, fontWeight: '600', color: NAVY },
  areaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: PEACH,
  },
  areaPillText: { fontSize: 12.5, fontWeight: '500', color: NAVY },
  clientChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#F8FAFC',
  },
  clientChipText: { fontSize: 13, fontWeight: '600', color: NAVY },
  portfolioImg: {
    width: 148,
    height: 104,
    borderRadius: 12,
    backgroundColor: PEACH,
    borderWidth: 1,
    borderColor: LINE,
  },
  pkgCount: { fontSize: 12.5, fontWeight: '600', color: MUTED },
  pkgList: { gap: 12 },
  pkgCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    gap: 10,
    shadowColor: NAVY,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  pkgTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pkgThumb: { width: 54, height: 54, borderRadius: 12, backgroundColor: PEACH },
  pkgThumbFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: ORANGE_SOFT },
  pkgTitle: { fontSize: 15, fontWeight: '700', color: NAVY, lineHeight: 20 },
  pkgMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pkgMetaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: PEACH,
  },
  pkgMetaText: { fontSize: 11, fontWeight: '500', color: NAVY },
  pkgDesc: { fontSize: 13, color: '#475569', lineHeight: 18 },
  pkgFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  pkgRateLabel: { fontSize: 11, color: MUTED, fontWeight: '500' },
  pkgPrice: { fontSize: 15.5, fontWeight: '700', color: NAVY },
  pkgBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: ORANGE,
  },
  pkgBookBtnText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  writeReviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7.5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ORANGE,
    backgroundColor: ORANGE_SOFT,
  },
  writeReviewBtnActive: { backgroundColor: ORANGE, borderColor: ORANGE },
  writeReviewBtnText: { fontSize: 12.5, fontWeight: '600', color: ORANGE },
  writeReviewBtnTextActive: { color: '#FFFFFF' },
  inlineCard: {
    marginTop: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: PEACH,
    gap: 10,
  },
  inlineCardTitle: { fontSize: 14, fontWeight: '600', color: NAVY },
  starsRow: { flexDirection: 'row', gap: 8 },
  input: {
    height: 44,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 12,
    fontSize: 14,
    color: NAVY,
  },
  textArea: {
    minHeight: 72,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 12,
    paddingTop: 10,
    fontSize: 14,
    color: NAVY,
    textAlignVertical: 'top',
  },
  inlineActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  ghostBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  ghostBtnText: { fontSize: 13, fontWeight: '600', color: MUTED },
  orangeSmallBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: ORANGE,
  },
  orangeSmallBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  reviewItem: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 4,
  },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewAuthor: { fontSize: 13.5, fontWeight: '600', color: NAVY },
  reviewMeta: { fontSize: 12, color: ORANGE, fontWeight: '600' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: LINE,
    backgroundColor: '#FFFFFF',
  },
  bottomPrice: { fontSize: 16, fontWeight: '700', color: NAVY },
  bottomSub: { fontSize: 11.5, color: MUTED, marginTop: 1 },
  bookCtaBtn: {
    height: 46,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: ORANGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  bookCtaText: { fontSize: 14.5, fontWeight: '700', color: '#FFFFFF' },
});
